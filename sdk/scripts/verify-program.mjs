#!/usr/bin/env node
// Verifies that the checked-in IDL matches the program actually deployed on
// devnet: every instruction discriminator must dispatch to its handler, and
// every account discriminator must appear in the program's ELF.
//
//   npm run verify:program
//
// Read-only: it simulates transactions, it never signs or sends one.
import { Connection, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { sha256 } from "@noble/hashes/sha2";
import { readFileSync } from "node:fs";

const RPC = process.env.SOLANA_RPC ?? "https://api.devnet.solana.com";
const idl = JSON.parse(readFileSync(new URL("../../idl/stokvel.json", import.meta.url), "utf8"));
const programId = new PublicKey(idl.metadata?.address ?? "3JVzUuWfEeohApbvRRrwG8o5cSU9cNRnq8Q6YQ7mR6uU");

const discriminator = (preimage) =>
  Buffer.from(sha256(new TextEncoder().encode(preimage)).slice(0, 8));

const pascal = (snakeName) =>
  snakeName
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
// The IDL names instructions in camelCase; the on-chain discriminator is the
// hash of the Rust snake_case name.
const snake = (camelName) => camelName.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();

async function rpc(method, params) {
  let lastError;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const response = await fetch(RPC, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      const body = await response.json();
      if (body.error) throw new Error(`${method}: ${body.error.message}`);
      return body.result;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
    }
  }
  throw lastError;
}

async function main() {
  const connection = new Connection(RPC, "confirmed");

  // 1. The program account points at a ProgramData account holding the ELF.
  const program = await rpc("getAccountInfo", [programId.toBase58(), { encoding: "base64" }]);
  if (!program.value?.executable) throw new Error(`${programId} is not executable on ${RPC}`);
  const header = Buffer.from(program.value.data[0], "base64");
  const programData = new PublicKey(header.subarray(4, 36));
  const data = await rpc("getAccountInfo", [programData.toBase58(), { encoding: "base64" }]);
  const elf = Buffer.from(data.value.data[0], "base64");
  if (elf.subarray(45, 49).toString("hex") !== "7f454c46") {
    throw new Error("ProgramData does not start with an ELF header");
  }

  let failures = 0;
  const check = (ok, label, detail) => {
    if (!ok) failures += 1;
    console.log(`${ok ? "  ok  " : " FAIL "} ${label}${detail ? `  ${detail}` : ""}`);
  };

  console.log(`\nProgram ${programId.toBase58()}`);
  console.log(`ProgramData ${programData.toBase58()} · ${elf.length} bytes\n`);

  // 2. Account discriminators are compiled into the binary as constants.
  console.log("Accounts");
  for (const account of idl.accounts ?? []) {
    const bytes = discriminator(`account:${account.name}`);
    check(elf.includes(bytes), account.name, bytes.toString("hex"));
  }

  // 3. Each instruction discriminator must reach its handler. A simulation with
  //    one account fails after dispatch, so the log names the handler.
  //    The upgrade authority pays the (simulated) fee.
  //    ProgramData header: [tag:4][slot:8][option:1][authority:32][ELF...]
  if (elf[12] !== 1) {
    throw new Error("Program has no upgrade authority to use as a simulation payer");
  }
  const payer = new PublicKey(elf.subarray(13, 45));
  const { blockhash } = await connection.getLatestBlockhash();

  const simulate = async (instructionData) => {
    const instruction = new TransactionInstruction({
      programId,
      keys: [{ pubkey: payer, isSigner: true, isWritable: true }],
      data: instructionData,
    });
    const transaction = new Transaction({ feePayer: payer, recentBlockhash: blockhash }).add(instruction);
    const encoded = transaction
      .serialize({ requireAllSignatures: false, verifySignatures: false })
      .toString("base64");
    const result = await rpc("simulateTransaction", [
      encoded,
      { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true },
    ]);
    return (result.value?.logs ?? []).join("\n");
  };

  console.log("\nInstructions");
  for (const instruction of idl.instructions ?? []) {
    const bytes = discriminator(`global:${snake(instruction.name)}`);
    const logs = await simulate(bytes);
    const expected = `Instruction: ${pascal(snake(instruction.name))}`;
    check(logs.includes(expected), instruction.name, bytes.toString("hex"));
    if (!logs.includes(expected)) {
      console.log(`        expected log: ${expected}`);
      console.log(`        got: ${logs.split("\n").slice(0, 3).join(" | ")}`);
    }
  }

  console.log("\nUnknown discriminator");
  const bogus = await simulate(Buffer.alloc(8, 7));
  check(bogus.includes("InstructionFallbackNotFound"), "fallback rejects unknown bytes");

  console.log(failures === 0 ? "\nAll checks passed.\n" : `\n${failures} check(s) failed.\n`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
