/** Format raw token units for display without pulling in a bignumber lib. */
export function formatUnits(raw: bigint, decimals = 6): string {
  const negative = raw < 0n;
  const value = negative ? -raw : raw;
  const base = 10n ** BigInt(decimals);
  const whole = value / base;
  const fraction = (value % base).toString().padStart(decimals, "0");
  const trimmed = fraction.replace(/0+$/, "");
  const body = trimmed ? `${whole}.${trimmed}` : whole.toString();
  return negative ? `-${body}` : body;
}

/** Parse a human decimal string into raw units, rejecting junk input. */
export function parseUnits(value: string, decimals = 6): bigint {
  const trimmed = value.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error(`"${value}" is not a positive decimal amount`);
  }
  const [whole, fraction = ""] = trimmed.split(".");
  if (fraction.length > decimals) {
    throw new Error(`At most ${decimals} decimal places are supported`);
  }
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(fraction.padEnd(decimals, "0"));
}

export function shortKey(key: string, size = 4): string {
  return key.length <= size * 2 + 3 ? key : `${key.slice(0, size)}…${key.slice(-size)}`;
}

export function toUnixSeconds(value: string): number {
  const ms = new Date(value).getTime();
  if (Number.isNaN(ms)) throw new Error("Pick a valid date and time");
  return Math.floor(ms / 1000);
}
