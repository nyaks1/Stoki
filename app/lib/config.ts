import { PublicKey } from "@solana/web3.js";

// Next only inlines `process.env.NEXT_PUBLIC_*` when the property is written
// out literally, so every value is referenced statically here.

export const RPC_ENDPOINT =
  process.env.NEXT_PUBLIC_SOLANA_RPC ?? "https://api.devnet.solana.com";

export const POLLAR_KEY =
  process.env.NEXT_PUBLIC_POLLAR_KEY ??
  "pub_testnet_750b07af5aae201e358f27e777af5225";

export const PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_PROGRAM_ID ??
    "3JVzUuWfEeohApbvRRrwG8o5cSU9cNRnq8Q6YQ7mR6uU"
);

/** Devnet USDC, 6 decimals. */
export const USDC_MINT = new PublicKey(
  process.env.NEXT_PUBLIC_MINT ?? "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU"
);

export const USDC_DECIMALS = 6;

export const EXPLORER = (signature: string) =>
  `https://explorer.solana.com/tx/${signature}?cluster=devnet`;

export const ADDRESS_EXPLORER = (address: string) =>
  `https://explorer.solana.com/address/${address}?cluster=devnet`;

/** Circle's devnet faucet mints test USDC to any Solana address. */
export const FAUCET_URL = "https://faucet.circle.com/";
