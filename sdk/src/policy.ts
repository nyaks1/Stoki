import { PublicKey } from "@solana/web3.js";

/** Must match the `StokvelKind` enum in the program. */
export type StokvelKind = "rotating" | "burial" | "savings";

export interface StokvelPolicyInput {
  kind: StokvelKind;
  /** Contribution amount in human token units (e.g. 100 for 100 USDC) */
  contribution: number;
  /** Token decimals (defaults to 6) */
  decimals?: number;
  /** Contribution cycle length in days */
  periodDays: number;
  /**
   * Required approvals for a claim. The program requires at least 1 for every
   * kind; it is ignored for rotating payouts.
   */
  approvalsRequired?: number;
  /** Total expected members, used only for client-side quorum checks */
  memberCount?: number;
  /** SPL mint for the pot */
  mint: PublicKey | string;
  /** Unix seconds; required for savings pots, must be in the future */
  unlockTimestamp?: number;
}

export interface NormalizedStokvelPolicy {
  kind: StokvelKind;
  /** Anchor enum argument, e.g. `{ rotating: {} }` */
  kindArg: Record<string, Record<string, never>>;
  contributionRaw: bigint;
  decimals: number;
  periodSecs: bigint;
  approvalsRequired: number;
  mint: PublicKey;
  unlockTimestamp: bigint;
}

const KIND_ARG: Record<StokvelKind, Record<string, Record<string, never>>> = {
  rotating: { rotating: {} },
  burial: { burial: {} },
  savings: { savings: {} },
};

export function normalizeAndValidatePolicy(
  input: StokvelPolicyInput
): NormalizedStokvelPolicy {
  if (!Number.isFinite(input.contribution) || input.contribution <= 0) {
    throw new Error("Policy error: contribution must be greater than 0.");
  }

  if (!Number.isInteger(input.periodDays) || input.periodDays <= 0) {
    throw new Error("Policy error: periodDays must be a positive integer.");
  }

  const decimals = input.decimals ?? 6;
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
    throw new Error("Policy error: decimals must be an integer between 0 and 18.");
  }

  // The program rejects approvalsRequired == 0 for every kind.
  const approvalsRequired = input.approvalsRequired ?? 1;
  if (!Number.isInteger(approvalsRequired) || approvalsRequired < 1) {
    throw new Error("Policy error: approvalsRequired must be at least 1.");
  }

  if (
    typeof input.memberCount === "number" &&
    input.memberCount > 0 &&
    approvalsRequired > input.memberCount
  ) {
    throw new Error(
      `Policy error: approvalsRequired (${approvalsRequired}) cannot exceed memberCount (${input.memberCount}).`
    );
  }

  const unlockTimestamp = input.unlockTimestamp ?? 0;
  if (input.kind === "savings") {
    const now = Math.floor(Date.now() / 1000);
    if (!Number.isInteger(unlockTimestamp) || unlockTimestamp <= now) {
      throw new Error(
        "Policy error: savings pots require a future unlockTimestamp (unix seconds)."
      );
    }
  }

  const mint =
    typeof input.mint === "string" ? new PublicKey(input.mint) : input.mint;

  // `toFixed` keeps this exact (no binary floating-point drift) and is safe for
  // realistic token amounts.
  const contributionRaw = BigInt(input.contribution.toFixed(decimals).replace(".", ""));
  if (contributionRaw <= 0n) {
    throw new Error("Policy error: raw token contribution must be > 0.");
  }

  return {
    kind: input.kind,
    kindArg: KIND_ARG[input.kind],
    contributionRaw,
    decimals,
    periodSecs: BigInt(input.periodDays) * 86_400n,
    approvalsRequired,
    mint,
    unlockTimestamp: BigInt(unlockTimestamp),
  };
}

export function kindFromAnchorEnum(value: Record<string, unknown>): StokvelKind {
  const key = Object.keys(value)[0];
  if (key === "rotating" || key === "burial" || key === "savings") {
    return key;
  }
  throw new Error(`Unknown stokvel kind returned by the program: ${key}`);
}
