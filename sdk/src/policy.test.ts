import test from "node:test";
import assert from "node:assert/strict";
import { Keypair, PublicKey } from "@solana/web3.js";
import { normalizeAndValidatePolicy } from "./policy";
import { deriveStokvelPda, deriveVaultPda } from "./pdas";

test("normalizes burial policy and converts decimal contribution to raw units", () => {
  const mint = Keypair.generate().publicKey;
  const policy = normalizeAndValidatePolicy({
    kind: "burial",
    contribution: 100,
    decimals: 6,
    periodDays: 30,
    approvalsRequired: 3,
    memberCount: 5,
    mint,
  });

  assert.equal(policy.kindCode, 1);
  assert.equal(policy.contributionRaw, 100_000_000n);
  assert.equal(policy.periodSeconds, 30 * 86_400);
  assert.equal(policy.approvalsRequired, 3);
  assert.ok(policy.mint instanceof PublicKey);
});

test("rejects burial policy with approvalsRequired < 1", () => {
  const mint = Keypair.generate().publicKey;
  assert.throws(() => {
    normalizeAndValidatePolicy({
      kind: "burial",
      contribution: 50,
      periodDays: 30,
      approvalsRequired: 0,
      mint,
    });
  });
});

test("derives deterministic stokvel and vault PDAs", () => {
  const programId = Keypair.generate().publicKey;
  const creator = Keypair.generate().publicKey;
  const [stokvelA] = deriveStokvelPda(programId, creator, 1);
  const [stokvelB] = deriveStokvelPda(programId, creator, 1);
  const [vaultA] = deriveVaultPda(programId, stokvelA);

  assert.equal(stokvelA.toBase58(), stokvelB.toBase58());
  assert.notEqual(stokvelA.toBase58(), vaultA.toBase58());
});