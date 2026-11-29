/** Human-readable text for Anchor and Pollar failures. */
export function describeError(error: unknown): string {
  if (error && typeof error === "object") {
    const e = error as Record<string, any>;

    // Anchor: `{ error: { errorCode: { code, number }, errorMessage } }`
    const anchor = e.error;
    if (anchor?.errorCode?.code) {
      return `${anchor.errorCode.code}: ${anchor.errorMessage ?? "program rejected the call"}`;
    }

    // web3.js: logs live on the instruction error
    if (e.logs && Array.isArray(e.logs)) {
      const anchorLine = e.logs.find((line: string) =>
        /AnchorError|Error Code/.test(line)
      );
      if (anchorLine) return anchorLine.replace(/^Program log: /, "");
    }

    if (typeof e.code === "string" && typeof e.details === "string") {
      return `${e.code}: ${e.details}`;
    }
    if (typeof e.message === "string") return e.message;
  }
  return String(error);
}

/** The Pollar codes an integrator is expected to hit, with the fix. */
export const POLLAR_HINTS: Record<string, string> = {
  SOLANA_PROGRAM_NO_POLICY:
    "Pollar has no signing rule for this program yet. Add it under Wallets → Signing rules → Solana.",
  SOLANA_PROGRAM_INSTRUCTION_NOT_ALLOWED:
    "The program is allowlisted but this instruction is not. Add it to the rule, or turn on Allow every instruction (Test mode).",
  SOLANA_PROGRAM_SPEND_EXCEEDED:
    "The call moves more than the rule's spend limit allows. Raise the USDC or SOL limit.",
  SOLANA_PROGRAM_NOT_ALLOWED:
    "Pollar refused the call: every instruction must target an allowlisted program.",
  SOLANA_PROGRAM_CHANGED:
    "The program was redeployed after it was added. Confirm the new code in the dashboard.",
  SOLANA_PROGRAM_SPONSOR_CAP_REACHED:
    "The app's daily sponsorship cap is used up; the user's wallet pays instead.",
  SDK_CONFIRMATION_DECLINED: "The user declined the signature.",
  TX_NO_TRUSTLINE: "The wallet has no token account for this mint yet. Fund it first.",
};
