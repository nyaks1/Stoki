import { AnchorProvider, BN, Idl, Program } from "@coral-xyz/anchor";
import { sha256 } from "@noble/hashes/sha2";
import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import {
  kindFromAnchorEnum,
  normalizeAndValidatePolicy,
  NormalizedStokvelPolicy,
  StokvelKind,
  StokvelPolicyInput,
} from "./policy";
import {
  deriveApprovalPda,
  deriveClaimPda,
  deriveMemberPda,
  deriveStokvelPda,
  deriveVaultPda,
} from "./pdas";

/** Signs and submits a batch of instructions, returning the transaction signature. */
export type SendInstructions = (
  instructions: TransactionInstruction[]
) => Promise<string>;

export interface PollarOutcome {
  status: "success" | "pending" | "cosign_pending" | "error";
  hash?: string;
  code?: string;
  details?: string;
}

/** The subset of `@pollar/core`'s client this SDK needs. */
export interface PollarLike {
  solana: {
    callProgram(
      params: { instructions: TransactionInstruction[] },
      opts?: { idempotencyKey?: string }
    ): Promise<PollarOutcome>;
  };
}

export interface StokvelConfig {
  connection: Connection;
  programId: PublicKey;
  /** `idl/stokvel.json`, unmodified */
  idl: Idl;
  /** The signing wallet (a Pollar wallet or a browser wallet) */
  wallet: PublicKey;
  send: SendInstructions;
}

export interface StokvelState {
  authority: PublicKey;
  mint: PublicKey;
  id: BN;
  kind: Record<string, unknown>;
  contribution: BN;
  periodSecs: BN;
  approvalsRequired: number;
  unlockTs: BN;
  memberCount: number;
  cycle: number;
  cycleContributions: number;
  claimCount: number;
  sealed: boolean;
  bump: number;
}

export interface MemberState {
  stokvel: PublicKey;
  wallet: PublicKey;
  role: Record<string, unknown>;
  index: number;
  cyclesPaid: number;
  lastContributedCycle: number;
  bump: number;
}

export interface ClaimState {
  stokvel: PublicKey;
  claimId: BN;
  beneficiary: PublicKey;
  amount: BN;
  approvals: number;
  executed: boolean;
  bump: number;
}

export interface CreateStokvelOptions extends StokvelConfig {
  policy: StokvelPolicyInput;
  /** Deterministic stokvel id; defaults to the current timestamp */
  id?: bigint | number;
}

/**
 * Playground emits the pre-0.30 IDL shape: `{ defined: "Name" }` and
 * `"publicKey"`. Anchor 0.30+ reads `{ defined: { name: "Name" } }` and
 * `"pubkey"`. Accept both so the checked-in IDL works as-is.
 */
export function normalizeIdl(idl: Idl): Idl {
  const clone = JSON.parse(JSON.stringify(idl)) as unknown;

  const normalizeType = (type: unknown): unknown => {
    if (typeof type === "string") {
      return type === "publicKey" ? "pubkey" : type;
    }
    if (Array.isArray(type)) {
      return type.map(normalizeType);
    }
    if (!type || typeof type !== "object") {
      return type;
    }
    const record = type as Record<string, unknown>;
    if (typeof record.defined === "string") {
      return { defined: { name: record.defined } };
    }
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(record)) {
      out[key] =
        key === "vec" || key === "option"
          ? normalizeType(value)
          : key === "array" && Array.isArray(value)
          ? [normalizeType(value[0]), value[1]]
          : value;
    }
    return out;
  };

  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!node || typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    if ("type" in record) {
      record.type = normalizeType(record.type);
    }
    for (const value of Object.values(record)) walk(value);
  };

  walk(clone);

  // Playground IDLs predate Anchor 0.30's explicit discriminators.
  const doc = clone as {
    instructions?: Array<{ name: string; discriminator?: number[] }>;
    accounts?: Array<{ name: string; discriminator?: number[] }>;
  };
  const discriminator = (preimage: string): number[] =>
    Array.from(sha256(new TextEncoder().encode(preimage)).slice(0, 8));
  const snakeCase = (name: string): string =>
    name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();

  for (const ix of doc.instructions ?? []) {
    if (!ix.discriminator) {
      ix.discriminator = discriminator(`global:${snakeCase(ix.name)}`);
    }
  }
  for (const account of doc.accounts ?? []) {
    if (!account.discriminator) {
      account.discriminator = discriminator(`account:${account.name}`);
    }
  }

  // Anchor 0.30 also resolves account layouts from `idl.types`; pre-0.30
  // IDLs keep them inline under `accounts`.
  const docWithTypes = clone as {
    accounts?: Array<{ name: string; type: unknown }>;
    types?: Array<{ name: string; type: unknown }>;
  };
  docWithTypes.types ??= [];
  for (const account of docWithTypes.accounts ?? []) {
    if (!docWithTypes.types.some((type) => type.name === account.name)) {
      docWithTypes.types.push({ name: account.name, type: account.type });
    }
  }

  return clone as Idl;
}

/** Anchor 0.30 reads the program id from `idl.address`, so inject it. */
function buildProgram(cfg: StokvelConfig): Program<Idl> {
  const base = normalizeIdl(cfg.idl);
  const idl = {
    ...(base as unknown as Record<string, unknown>),
    address: cfg.programId.toBase58(),
  } as unknown as Idl;

  // `.instruction()` never signs, so this read-only wallet is enough.
  const readOnlyWallet = {
    publicKey: cfg.wallet,
    signTransaction: async () => {
      throw new Error("Stokvel SDK: this wallet is read-only; pass a send() that signs.");
    },
    signAllTransactions: async () => {
      throw new Error("Stokvel SDK: this wallet is read-only; pass a send() that signs.");
    },
  };

  const provider = new AnchorProvider(cfg.connection, readOnlyWallet as never, {
    commitment: "confirmed",
  });
  return new Program(idl, provider);
}

export class Stokvel {
  readonly address: PublicKey;
  readonly vault: PublicKey;
  readonly mint: PublicKey;
  readonly kind: StokvelKind;
  /** Present only when the instance was created locally, not loaded from chain. */
  readonly policy?: NormalizedStokvelPolicy;

  private readonly program: Program<Idl>;

  private constructor(
    private readonly cfg: StokvelConfig,
    program: Program<Idl>,
    address: PublicKey,
    vault: PublicKey,
    mint: PublicKey,
    kind: StokvelKind,
    policy?: NormalizedStokvelPolicy
  ) {
    this.program = program;
    this.address = address;
    this.vault = vault;
    this.mint = mint;
    this.kind = kind;
    this.policy = policy;
  }

  static async create(opts: CreateStokvelOptions): Promise<Stokvel> {
    const policy = normalizeAndValidatePolicy(opts.policy);
    const id = BigInt(opts.id ?? Date.now());
    const program = buildProgram(opts);

    const [address] = deriveStokvelPda(opts.programId, opts.wallet, id);
    const [vault] = deriveVaultPda(opts.programId, address);
    const [creatorMember] = deriveMemberPda(opts.programId, address, opts.wallet);

    const ix = await (program.methods as any)
      .createStokvel(
        new BN(id.toString()),
        policy.kindArg,
        new BN(policy.contributionRaw.toString()),
        new BN(policy.periodSecs.toString()),
        policy.approvalsRequired,
        new BN(policy.unlockTimestamp.toString())
      )
      .accounts({
        authority: opts.wallet,
        mint: policy.mint,
        stokvel: address,
        creatorMember,
        vault,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .instruction();

    await opts.send([ix]);

    return new Stokvel(
      opts,
      program,
      address,
      vault,
      policy.mint,
      policy.kind,
      policy
    );
  }

  static async load(cfg: StokvelConfig, address: PublicKey): Promise<Stokvel> {
    const program = buildProgram(cfg);
    const state = (await (program.account as any).stokvel.fetch(
      address
    )) as StokvelState;
    const [vault] = deriveVaultPda(cfg.programId, address);
    return new Stokvel(
      cfg,
      program,
      address,
      vault,
      state.mint,
      kindFromAnchorEnum(state.kind)
    );
  }

  /** Treasury-only: add a member before the roster is sealed. */
  async addMember(newMember: PublicKey): Promise<string> {
    const [member] = deriveMemberPda(
      this.program.programId,
      this.address,
      newMember
    );

    const ix = await (this.program.methods as any)
      .addMember()
      .accounts({
        authority: this.cfg.wallet,
        stokvel: this.address,
        newMember,
        member,
        systemProgram: SystemProgram.programId,
      })
      .instruction();

    return this.cfg.send([ix]);
  }

  /** Treasury-only: freeze the roster so the rotating maths cannot shift. */
  async sealRoster(): Promise<string> {
    const ix = await (this.program.methods as any)
      .sealRoster()
      .accounts({
        authority: this.cfg.wallet,
        stokvel: this.address,
      })
      .instruction();

    return this.cfg.send([ix]);
  }

  async contribute(): Promise<string> {
    const [member] = deriveMemberPda(
      this.program.programId,
      this.address,
      this.cfg.wallet
    );
    const memberTokenAccount = getAssociatedTokenAddressSync(
      this.mint,
      this.cfg.wallet
    );

    const ix = await (this.program.methods as any)
      .contribute()
      .accounts({
        wallet: this.cfg.wallet,
        stokvel: this.address,
        member,
        vault: this.vault,
        memberTokenAccount,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .instruction();

    return this.cfg.send([ix]);
  }

  async proposeClaim(params: {
    claimId: bigint | number;
    beneficiary: PublicKey;
    amountRaw: bigint | number;
  }): Promise<string> {
    const [claim] = deriveClaimPda(
      this.program.programId,
      this.address,
      params.claimId
    );
    const [proposerMember] = deriveMemberPda(
      this.program.programId,
      this.address,
      this.cfg.wallet
    );

    const ix = await (this.program.methods as any)
      .proposeClaim(
        new BN(params.claimId.toString()),
        params.beneficiary,
        new BN(params.amountRaw.toString())
      )
      .accounts({
        proposer: this.cfg.wallet,
        proposerMember,
        stokvel: this.address,
        vault: this.vault,
        claim,
        systemProgram: SystemProgram.programId,
      })
      .instruction();

    return this.cfg.send([ix]);
  }

  async approve(claimId: bigint | number): Promise<string> {
    const [claim] = deriveClaimPda(
      this.program.programId,
      this.address,
      claimId
    );
    const [approverMember] = deriveMemberPda(
      this.program.programId,
      this.address,
      this.cfg.wallet
    );
    const [approval] = deriveApprovalPda(
      this.program.programId,
      claim,
      this.cfg.wallet
    );

    const ix = await (this.program.methods as any)
      .approveClaim(new BN(claimId.toString()))
      .accounts({
        wallet: this.cfg.wallet,
        approverMember,
        stokvel: this.address,
        claim,
        approval,
        systemProgram: SystemProgram.programId,
      })
      .instruction();

    return this.cfg.send([ix]);
  }

  /**
   * Permissionless. Succeeds only if the policy passes (turn + full cycle for
   * rotating, k-of-n for burial, unlock time + k-of-n for savings).
   */
  async execute(
    claimId: bigint | number,
    opts?: { beneficiaryTokenAccount?: PublicKey }
  ): Promise<string> {
    const claim = await this.fetchClaim(claimId);
    const ix = await this.buildExecuteInstruction(claim, opts);
    return this.cfg.send([ix]);
  }

  /**
   * Builds the payout instruction for a claim you already hold. Kept separate
   * from `execute` so callers (and tests) can inspect it without an RPC read.
   */
  async buildExecuteInstruction(
    claim: ClaimState,
    opts?: { beneficiaryTokenAccount?: PublicKey }
  ): Promise<TransactionInstruction> {
    const claimId = claim.claimId;
    const [claimPda] = deriveClaimPda(
      this.program.programId,
      this.address,
      claimId
    );

    const beneficiaryTokenAccount =
      opts?.beneficiaryTokenAccount ??
      getAssociatedTokenAddressSync(this.mint, claim.beneficiary);

    // Rotating payouts must name the beneficiary's Member PDA; burial and
    // savings beneficiaries may be non-members, so any account is accepted.
    const beneficiaryMember =
      this.kind === "rotating"
        ? deriveMemberPda(
            this.program.programId,
            this.address,
            claim.beneficiary
          )[0]
        : claim.beneficiary;

    return (this.program.methods as any)
      .executePayout(new BN(claimId.toString()))
      .accounts({
        executor: this.cfg.wallet,
        stokvel: this.address,
        claim: claimPda,
        vault: this.vault,
        beneficiaryTokenAccount,
        beneficiaryMember,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .instruction();
  }

  async fetch(): Promise<StokvelState> {
    return (await (this.program.account as any).stokvel.fetch(
      this.address
    )) as StokvelState;
  }

  async fetchMembers(): Promise<
    Array<{ publicKey: PublicKey; account: MemberState }>
  > {
    return (await (this.program.account as any).member.all([
      { memcmp: { offset: 8, bytes: this.address.toBase58() } },
    ])) as Array<{ publicKey: PublicKey; account: MemberState }>;
  }

  async fetchClaims(): Promise<
    Array<{ publicKey: PublicKey; account: ClaimState }>
  > {
    return (await (this.program.account as any).claim.all([
      { memcmp: { offset: 8, bytes: this.address.toBase58() } },
    ])) as Array<{ publicKey: PublicKey; account: ClaimState }>;
  }

  async fetchClaim(claimId: bigint | number): Promise<ClaimState> {
    const [claimPda] = deriveClaimPda(
      this.program.programId,
      this.address,
      claimId
    );
    return (await (this.program.account as any).claim.fetch(
      claimPda
    )) as ClaimState;
  }
}

/** Send through a normal Anchor provider (browser wallet, server keypair). */
export function anchorSender(provider: AnchorProvider): SendInstructions {
  return async (instructions) => {
    const tx = new Transaction().add(...instructions);
    return provider.sendAndConfirm(tx, [], { commitment: "confirmed" });
  };
}

/** Send through Pollar: social login, embedded wallet, sponsored fees. */
export function pollarSender(pollar: PollarLike): SendInstructions {
  return async (instructions) => {
    const outcome = await pollar.solana.callProgram({ instructions });
    if (outcome.status === "error") {
      throw new Error(
        `Pollar program call failed${outcome.code ? `: ${outcome.code}` : ""}${
          outcome.details ? ` (${outcome.details})` : ""
        }`
      );
    }
    if (!outcome.hash) {
      throw new Error(
        outcome.status === "cosign_pending"
          ? "Pollar is waiting for the user to approve the call on their device."
          : "Pollar returned no transaction signature"
      );
    }
    return outcome.hash;
  };
}
