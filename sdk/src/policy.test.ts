import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { normalizeAndValidatePolicy } from "./policy";
import {
  deriveApprovalPda,
  deriveClaimPda,
  deriveStokvelPda,
  deriveVaultPda,
} from "./pdas";
import { Stokvel } from "./stokvel";

const PROGRAM_ID = new PublicKey(
  "3JVzUuWfEeohApbvRRrwG8o5cSU9cNRnq8Q6YQ7mR6uU"
);
const idl = JSON.parse(
  readFileSync(join(process.cwd(), "../idl/stokvel.json"), "utf8")
);

test("normalizes a rotating policy into program arguments", () => {
  const mint = Keypair.generate().publicKey;
  const policy = normalizeAndValidatePolicy({
    kind: "rotating",
    contribution: 10,
    decimals: 6,
    periodDays: 30,
    mint,
  });

  assert.deepEqual(policy.kindArg, { rotating: {} });
  assert.equal(policy.contributionRaw, 10_000_000n);
  assert.equal(policy.periodSecs, 30n * 86_400n);
  assert.equal(policy.approvalsRequired, 1);
  assert.equal(policy.unlockTimestamp, 0n);
});

test("rejects approvalsRequired below 1, which the program always requires", () => {
  assert.throws(() =>
    normalizeAndValidatePolicy({
      kind: "burial",
      contribution: 50,
      periodDays: 30,
      approvalsRequired: 0,
      mint: Keypair.generate().publicKey,
    })
  );
});

test("savings requires a future unlockTimestamp", () => {
  const mint = Keypair.generate().publicKey;
  assert.throws(() =>
    normalizeAndValidatePolicy({ kind: "savings", contribution: 50, periodDays: 30, mint })
  );
  const ok = normalizeAndValidatePolicy({
    kind: "savings",
    contribution: 50,
    periodDays: 30,
    mint,
    unlockTimestamp: Math.floor(Date.now() / 1000) + 3600,
  });
  assert.deepEqual(ok.kindArg, { savings: {} });
});

test("derives deterministic stokvel, vault, member and approval PDAs", () => {
  const authority = Keypair.generate().publicKey;
  const member = Keypair.generate().publicKey;

  const [a] = deriveStokvelPda(PROGRAM_ID, authority, 1);
  const [b] = deriveStokvelPda(PROGRAM_ID, authority, 1);
  const [vault] = deriveVaultPda(PROGRAM_ID, a);
  const [claim] = deriveClaimPda(PROGRAM_ID, a, 1);
  const [approval] = deriveApprovalPda(PROGRAM_ID, claim, member);

  assert.equal(a.toBase58(), b.toBase58());
  assert.notEqual(a.toBase58(), vault.toBase58());
  assert.notEqual(claim.toBase58(), approval.toBase58());
});

test("builds a create_stokvel instruction against the real IDL, offline", async () => {
  const authority = Keypair.generate().publicKey;
  const mint = Keypair.generate().publicKey;
  const sent: import("@solana/web3.js").TransactionInstruction[] = [];

  const stokvel = await Stokvel.create({
    connection: new Connection("http://127.0.0.1:8899"),
    programId: PROGRAM_ID,
    idl,
    wallet: authority,
    send: async (ixs) => {
      sent.push(...ixs);
      return "fake-signature";
    },
    policy: { kind: "rotating", contribution: 10, periodDays: 30, mint },
    id: 1,
  });

  assert.equal(sent.length, 1);
  assert.ok(sent[0].programId.equals(PROGRAM_ID));
  assert.ok(sent[0].data.length > 8, "has an 8-byte discriminator plus args");

  const [expected] = deriveStokvelPda(PROGRAM_ID, authority, 1);
  assert.equal(stokvel.address.toBase58(), expected.toBase58());
  assert.ok(stokvel.vault.equals(deriveVaultPda(PROGRAM_ID, expected)[0]));
});
