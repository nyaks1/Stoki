import { PublicKey } from "@solana/web3.js";

// Next only inlines `process.env.NEXT_PUBLIC_*` when the property is written
// out literally, so every value is referenced statically here.

const STOKI_PROGRAM = "3JVzUuWfEeohApbvRRrwG8o5cSU9cNRnq8Q6YQ7mR6uU";
/** Devnet USDC, 6 decimals. */
const DEVNET_USDC = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

/**
 * Reads a base58 address from the environment and falls back to the known-good
 * devnet value. Hosting dashboards make it easy to paste a key into the wrong
 * variable or to leave a trailing newline, and a typo there should not take the
 * whole build down.
 */
function address(value: string | undefined, fallback: string, name: string): PublicKey {
  const candidate = value?.trim();
  if (candidate) {
    try {
      return new PublicKey(candidate);
    } catch {
      console.warn(`[config] ${name} is not a base58 address; falling back to ${fallback}`);
    }
  }
  return new PublicKey(fallback);
}

export const RPC_ENDPOINT =
  process.env.NEXT_PUBLIC_SOLANA_RPC?.trim() || "https://api.devnet.solana.com";

export const POLLAR_KEY =
  process.env.NEXT_PUBLIC_POLLAR_KEY?.trim() ||
  "pub_testnet_750b07af5aae201e358f27e777af5225";

export const PROGRAM_ID = address(
  process.env.NEXT_PUBLIC_PROGRAM_ID,
  STOKI_PROGRAM,
  "NEXT_PUBLIC_PROGRAM_ID"
);

export const USDC_MINT = address(
  process.env.NEXT_PUBLIC_MINT,
  DEVNET_USDC,
  "NEXT_PUBLIC_MINT"
);

export const USDC_DECIMALS = 6;

export const EXPLORER = (signature: string) =>
  `https://explorer.solana.com/tx/${signature}?cluster=devnet`;

export const ADDRESS_EXPLORER = (address: string) =>
  `https://explorer.solana.com/address/${address}?cluster=devnet`;

/** Circle's devnet faucet mints test USDC to any Solana address. */
export const FAUCET_URL = "https://faucet.circle.com/";
