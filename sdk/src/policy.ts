import { PublicKey } from "@solana/web3.js";

export type StokvelKind = "rotating" | "burial" | "savings" | "grocery";

export interface StokvelPolicyInput {
  kind: StokvelKind;
  /** Contribution amount in human token units (e.g., 100) */
  contribution: number;
  /** Token decimals (defaults to 6; use 0 if working in integer units) */
  decimals?: number;
  /** Contribution cycle length in days (e.g., 30) */
  periodDays: number;
  /** Required approvals (k) for claim/payout execution; defaults to 1 for pure rotating */
  approvalsRequired?: number;
  /** Total expected members (n) if enforcing quorum bounds client-side */
  memberCount?: number;
  /** SPL mint address for the stokvel pot */
  mint: PublicKey | string;
  /** Optional ordered member pubkeys for rotating turn sequence */
  rotationOrder?: Array<PublicKey | string>;
  /** Optional unix timestamp (seconds) for time-locked savings/grocery pots */
  unlockTimestamp?: number;
}

export interface NormalizedStokvelPolicy {
  kind: StokvelKind;
  kindCode: number; // 0 = rotating, 1 = burial, 2 = savings, 3 = grocery
  contributionRaw: bigint;
  decimals: number;
  periodSeconds: number;
  approvalsRequired: number;
  mint: PublicKey;
  rotationOrder: PublicKey[];
  unlockTimestamp: number;
}

const KIND_TO_CODE: Record<StokvelKind, number> = {
  rotating: 0,
  burial: 1,
  savings: 2,
  grocery: 3,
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

  const approvalsRequired =
    input.approvalsRequired ?? (input.kind === "rotating" ? 0 : 1);

  if (!Number.isInteger(approvalsRequired) || approvalsRequired < 0) {
    throw new Error("Policy error: approvalsRequired must be a non-negative integer.");
  }

  if (input.kind === "burial" && approvalsRequired < 1) {
    throw new Error(
      "Policy error: burial stokvels require approvalsRequired >= 1."
    );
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

  if (
    (input.kind === "savings" || input.kind === "grocery") &&
    (!input.unlockTimestamp || input.unlockTimestamp <= 0)
  ) {
    throw new Error(
      `Policy error: ${input.kind} policy requires a valid future unlockTimestamp.`
    );
  }

  const mint =
    typeof input.mint === "string" ? new PublicKey(input.mint) : input.mint;

  const rotationOrder = (input.rotationOrder ?? []).map((member) =>
    typeof member === "string" ? new PublicKey(member) : member
  );

  // Convert decimal contribution to raw token base units without floating-point drift
  const [whole, frac = ""] = input.contribution.toString().split(".");
  const paddedFrac = frac.padEnd(decimals, "0").slice(0, decimals);
  const contributionRaw = BigInt(`${whole}${paddedFrac}`);

  if (contributionRaw <= 0n) {
    throw new Error("Policy error: raw token contribution must be > 0.");
  }

  return {
    kind: input.kind,
    kindCode: KIND_TO_CODE[input.kind],
    contributionRaw,
    decimals,
    periodSeconds: input.periodDays * 86_400,
    approvalsRequired,
    mint,
    rotationOrder,
    unlockTimestamp: input.unlockTimestamp ?? 0,
  };
}