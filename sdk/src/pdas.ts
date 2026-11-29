import { PublicKey } from "@solana/web3.js";

/**
 * Browser-safe little-endian u64. `Buffer` is a Node global that Next does not
 * polyfill, so the SDK builds seed bytes with `DataView` instead.
 */
function u64LeBytes(value: bigint | number): Uint8Array {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigUint64(0, BigInt(value), true);
  return bytes;
}

function seed(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

export function deriveStokvelPda(
  programId: PublicKey,
  authority: PublicKey,
  id: bigint | number
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [seed("stokvel"), authority.toBytes(), u64LeBytes(id)],
    programId
  );
}

export function deriveVaultPda(
  programId: PublicKey,
  stokvelPda: PublicKey
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [seed("vault"), stokvelPda.toBytes()],
    programId
  );
}

export function deriveMemberPda(
  programId: PublicKey,
  stokvelPda: PublicKey,
  member: PublicKey
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [seed("member"), stokvelPda.toBytes(), member.toBytes()],
    programId
  );
}

export function deriveClaimPda(
  programId: PublicKey,
  stokvelPda: PublicKey,
  claimId: bigint | number
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [seed("claim"), stokvelPda.toBytes(), u64LeBytes(claimId)],
    programId
  );
}

export function deriveApprovalPda(
  programId: PublicKey,
  claimPda: PublicKey,
  member: PublicKey
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [seed("approval"), claimPda.toBytes(), member.toBytes()],
    programId
  );
}
