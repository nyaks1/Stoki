import { AnchorProvider, BN, Program, Idl } from "@coral-xyz/anchor";
import { Connection, PublicKey } from "@solana/web3.js";
import {
  normalizeAndValidatePolicy,
  NormalizedStokvelPolicy,
  StokvelPolicyInput,
} from "./policy";
import {
  deriveClaimPda,
  deriveMemberPda,
  deriveStokvelPda,
  deriveVaultPda,
} from "./pdas";

export interface AnchorWalletLike {
  publicKey: PublicKey;
  signTransaction: any;
  signAllTransactions: any;
}

export class Stokvel {
  public readonly address: PublicKey;
  public readonly vaultAddress: PublicKey;
  public readonly policy: NormalizedStokvelPolicy;

  private constructor(
    private readonly program: Program<Idl>,
    private readonly provider: AnchorProvider,
    address: PublicKey,
    vaultAddress: PublicKey,
    policy: NormalizedStokvelPolicy
  ) {
    this.address = address;
    this.vaultAddress = vaultAddress;
    this.policy = policy;
  }

  static async create(
    connection: Connection,
    wallet: AnchorWalletLike,
    idl: Idl,
    programId: PublicKey,
    policyInput: StokvelPolicyInput,
    stokvelId: bigint | number = Date.now()
  ): Promise<Stokvel> {
    const normalized = normalizeAndValidatePolicy(policyInput);
    const provider = new AnchorProvider(connection, wallet, {
      commitment: "confirmed",
    });
    const program = new Program(idl, provider);

    const [stokvelPda] = deriveStokvelPda(
      programId,
      wallet.publicKey,
      stokvelId
    );
    const [vaultPda] = deriveVaultPda(programId, stokvelPda);

    // Adjust instruction name & arg shapes to match your Anchor #[program] method
    await (program.methods as any)
      .createStokvel(
        new BN(stokvelId.toString()),
        normalized.kindCode,
        new BN(normalized.contributionRaw.toString()),
        new BN(normalized.periodSeconds),
        normalized.approvalsRequired,
        new BN(normalized.unlockTimestamp)
      )
      .accounts({
        creator: wallet.publicKey,
        stokvel: stokvelPda,
        vault: vaultPda,
        mint: normalized.mint,
      })
      .rpc();

    return new Stokvel(program, provider, stokvelPda, vaultPda, normalized);
  }

  async contribute(memberTokenAccount: PublicKey): Promise<string> {
    const [memberPda] = deriveMemberPda(
      this.program.programId,
      this.address,
      this.provider.wallet.publicKey
    );

    return await (this.program.methods as any)
      .contribute()
      .accounts({
        member: this.provider.wallet.publicKey,
        memberAccount: memberPda,
        stokvel: this.address,
        vault: this.vaultAddress,
        memberTokenAccount,
      })
      .rpc();
  }

  async proposeClaim(params: {
    claimId: bigint | number;
    beneficiary: PublicKey;
    amountRaw: bigint | number;
  }): Promise<string> {
    const [claimPda] = deriveClaimPda(
      this.program.programId,
      this.address,
      params.claimId
    );

    return await (this.program.methods as any)
      .proposeClaim(
        new BN(params.claimId.toString()),
        params.beneficiary,
        new BN(params.amountRaw.toString())
      )
      .accounts({
        proposer: this.provider.wallet.publicKey,
        stokvel: this.address,
        claim: claimPda,
      })
      .rpc();
  }

  async approve(claimId: bigint | number): Promise<string> {
    const [claimPda] = deriveClaimPda(
      this.program.programId,
      this.address,
      claimId
    );
    const [memberPda] = deriveMemberPda(
      this.program.programId,
      this.address,
      this.provider.wallet.publicKey
    );

    return await (this.program.methods as any)
      .approveClaim(new BN(claimId.toString()))
      .accounts({
        approver: this.provider.wallet.publicKey,
        memberAccount: memberPda,
        stokvel: this.address,
        claim: claimPda,
      })
      .rpc();
  }

  async execute(params: {
    claimId: bigint | number;
    beneficiaryTokenAccount: PublicKey;
  }): Promise<string> {
    const [claimPda] = deriveClaimPda(
      this.program.programId,
      this.address,
      params.claimId
    );

    return await (this.program.methods as any)
      .executePayout(new BN(params.claimId.toString()))
      .accounts({
        executor: this.provider.wallet.publicKey,
        stokvel: this.address,
        claim: claimPda,
        vault: this.vaultAddress,
        beneficiaryTokenAccount: params.beneficiaryTokenAccount,
      })
      .rpc();
  }
}