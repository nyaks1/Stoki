import { PublicKey } from "@solana/web3.js";

export function deriveStokvelPda(
  programId: PublicKey,
  creator: PublicKey,
  stokvelId: bigint | number
): [PublicKey, number] {
  const idBuf = Buffer.alloc(8);
  idBuf.writeBigUInt64LE(BigInt(stokvelId));

  return PublicKey.findProgramAddressSync(
    [Buffer.from("stokvel"), creator.toBuffer(), idBuf],
    programId
  );
}

export function deriveVaultPda(
  programId: PublicKey,
  stokvelPda: PublicKey
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), stokvelPda.toBuffer()],
    programId
  );
}

export function deriveMemberPda(
  programId: PublicKey,
  stokvelPda: PublicKey,
  member: PublicKey
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("member"), stokvelPda.toBuffer(), member.toBuffer()],
    programId
  );
}

export function deriveClaimPda(
  programId: PublicKey,
  stokvelPda: PublicKey,
  claimId: bigint | number
): [PublicKey, number] {
  const claimBuf = Buffer.alloc(8);
  claimBuf.writeBigUInt64LE(BigInt(claimId));

  return PublicKey.findProgramAddressSync(
    [Buffer.from("claim"), stokvelPda.toBuffer(), claimBuf],
    programId
  );
}