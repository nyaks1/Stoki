import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BN } from "@coral-xyz/anchor";
import { Connection, Keypair, PublicKey, TransactionInstruction } from "@solana/web3.js";
import { deriveApprovalPda, deriveClaimPda, deriveMemberPda } from "./pdas";
import { Stokvel } from "./stokvel";

const PROGRAM_ID = new PublicKey("3JVzUuWfEeohApbvRRrwG8o5cSU9cNRnq8Q6YQ7mR6uU");
const idl = JSON.parse(readFileSync(join(process.cwd(), "../idl/stokvel.json"), "utf8"));

/** These are compiled into the deployed binary; `npm run verify:program` re-checks them live. */
const DISCRIMINATORS: Record<string, string> = {
  createStokvel: "8bd6ff9a19624d40",
  addMember: "0d747b827ec63922",
  sealRoster: "8101e6933b174b90",
  contribute: "522144832000cd5f",
  proposeClaim: "46fe4a159e3dc3bd",
  approveClaim: "4ae4d33f8cff45d2",
  executePayout: "0c2334075f13a915",
};

function expectedAccountCount(name: string): number {
  const instruction = idl.instructions.find((entry: { name: string }) => entry.name === name);
  assert.ok(instruction, `IDL has ${name}`);
  return instruction.accounts.length;
}

test("builds every instruction with the deployed discriminators and account sets", async () => {
  const authority = Keypair.generate().publicKey;
  const other = Keypair.generate().publicKey;
  const mint = Keypair.generate().publicKey;
  const sent: TransactionInstruction[] = [];

  const stokvel = await Stokvel.create({
    connection: new Connection("http://127.0.0.1:8899"),
    programId: PROGRAM_ID,
    idl,
    wallet: authority,
    send: async (instructions) => {
      sent.push(...instructions);
      return "fake-signature";
    },
    policy: { kind: "rotating", contribution: 10, periodDays: 30, mint },
    id: 7,
  });

  await stokvel.addMember(other);
  await stokvel.sealRoster();
  await stokvel.contribute();
  await stokvel.proposeClaim({ claimId: 0, beneficiary: other, amountRaw: 20_000_000n });
  await stokvel.approve(0);

  const [claimPda] = deriveClaimPda(PROGRAM_ID, stokvel.address, 0);
  const [beneficiaryMember] = deriveMemberPda(PROGRAM_ID, stokvel.address, other);
  const executeIx = await stokvel.buildExecuteInstruction({
    stokvel: stokvel.address,
    claimId: new BN(0),
    beneficiary: other,
    amount: new BN(20_000_000),
    approvals: 0,
    executed: false,
    bump: 255,
  });
  sent.push(executeIx);

  const names = ["createStokvel", "addMember", "sealRoster", "contribute", "proposeClaim", "approveClaim"];
  assert.equal(sent.length, names.length + 1, "one instruction per action, plus the payout");

  sent.forEach((ix, index) => {
    assert.ok(ix.programId.equals(PROGRAM_ID), "instruction targets the stokvel program");
    const name = names[index] ?? "executePayout";
    assert.equal(
      ix.data.subarray(0, 8).toString("hex"),
      DISCRIMINATORS[name],
      `${name} discriminator`
    );
    assert.equal(ix.keys.length, expectedAccountCount(name), `${name} account count`);
  });

  // The payout must hand the program the beneficiary's Member PDA, not an
  // arbitrary account, or a rotating stokvel can never pay out.
  const executeKeys = executeIx.keys.map((key) => key.pubkey.toBase58());
  assert.ok(executeKeys.includes(claimPda.toBase58()), "claim PDA is passed");
  assert.ok(executeKeys.includes(beneficiaryMember.toBase58()), "beneficiary member PDA is passed");

  // And the approval must be the PDA derived from (claim, approver).
  const [approvalPda] = deriveApprovalPda(PROGRAM_ID, claimPda, authority);
  const approveKeys = sent[5].keys.map((key) => key.pubkey.toBase58());
  assert.ok(approveKeys.includes(approvalPda.toBase58()), "approval PDA is derived from claim + wallet");
});
