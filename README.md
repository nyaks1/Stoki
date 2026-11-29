<!-- Before submitting: replace [VIDEO_LINK] and [LIVE_DEMO_LINK] with real values. -->

# Stoki

**A rules-bound pooled-payout primitive for South African stokvel apps, built on Solana.**

Existing stokvel apps plug in our SDK, encode their stokvel's constitution as an on-chain policy, and every member gets an independent, live view of the pot. Money leaves the vault only when the policy says so. There is no withdraw button for a treasurer to abuse.

> Hackathon: Dev3pack Global Hackathon (27-29 Nov 2026) | Tracks: Best App Overall on Solana, Dev3pack South Africa Local Track

| | |
|---|---|
| **Devnet program ID** | `3JVzUuWfEeohApbvRRrwG8o5cSU9cNRnq8Q6YQ7mR6uU` ([view on Solana Explorer](https://explorer.solana.com/address/3JVzUuWfEeohApbvRRrwG8o5cSU9cNRnq8Q6YQ7mR6uU?cluster=devnet)) |
| **Demo video (under 2 min)** | [VIDEO_LINK] |
| **Live demo** | [LIVE_DEMO_LINK] |
| **Repo** | [github.com/nyaks1/Stoki](https://github.com/nyaks1/Stoki) |

---

## The problem

Stokvels hold an estimated R50bn+ in South Africa, and most run on trust in one person: the treasurer. When that trust breaks, members find out far too late:

- A treasurer was charged over R90k after members discovered no deposits had been made for 11 months ([TimesLive](https://www.timeslive.co.za/news/south-africa/2018-12-19-stokvel-treasurer-charged-with-stealing-r90000-from-members/)).
- About R92k went missing from a Port Alfred stokvel where the treasurer was tasked with depositing contributions over 11 months ([Dispatch](https://www.dispatchlive.co.za/business/2019-02-04-fresh-round-of-shame-for-councillor-accused-of-stealing-from-own-stokvel/)).
- Members of another society say their treasurer tried to run with about R129k ([IOL](https://iol.co.za/news/south-africa/northern-cape/2019-12-23-societys-treasurer-allegedly-runs-off-with-savings/)).

Digital stokvel apps (Altron, Komuniti, StokFella and others) improve record-keeping, but the app operator still holds the ledger and the money. Members have no independent proof.

**Our target:** cut detection lag from months to one contribution cycle.

## Why this is not "yet another on-chain ROSCA"

On-chain rotating-savings projects exist (for example Dhukuti Protocol on Solana and Saving Circles). They hard-code one rotating pot.

South African stokvels are defined by **their own constitution**: contribution size, payout timing and member roles ([overview](https://en.wikipedia.org/wiki/Stokvel)). Banks generally require one to open an account ([Cliffe Dekker Hofmeyr](https://www.cliffedekkerhofmeyr.com/practice-areas/guides/downloads/Stokvels-and-the-National-Credit-Regulator.pdf)). And the most common types in one 2012 survey were savings (43%), burial (22%) and grocery (16%) stokvels ([Springer](https://link.springer.com/chapter/10.1007/978-3-031-71653-9_4)), not only rotating pots.

> Unlike generic on-chain ROSCAs that hard-code one rotating pot, Stoki lets a stokvel app encode its own constitution as an enforceable policy, because SA stokvels are governed by bespoke constitutions and most are not classic rotating pots.

## How it works

One policy schema, three behaviours, all enforced by the same program:

| Template | Payout rule enforced on-chain |
|---|---|
| **Rotating** | Payout must equal one full pot (`contribution × memberCount`), the cycle must be complete, and the beneficiary must be the member whose `index == cycle % memberCount` |
| **Burial** | Any member proposes a claim for a beneficiary; `execute_payout` succeeds only after `approvals_required` distinct members approve |
| **Savings** | Same k-of-n rule as burial, plus `clock.unix_timestamp >= unlock_ts` |

**Key design rule:** the program has **no `withdraw` instruction**. `execute_payout` is permissionless and moves funds only if every policy check passes. The treasurer role can propose, but can never move funds alone.

### Program surface

| Instruction | Who signs | What it enforces |
|---|---|---|
| `create_stokvel` | creator | `contribution > 0`, `period_secs > 0`, `approvals_required >= 1`, savings unlock in the future; creator becomes member #0 with role `Treasurer` |
| `add_member` | treasurer | roster not sealed; assigns the next `index`, which fixes the rotating turn order |
| `seal_roster` | treasurer | at least two members; freezes the roster so the rotating maths cannot shift |
| `contribute` | member | roster sealed; one contribution per member per cycle; transfers exactly `contribution` into the vault |
| `propose_claim` | member | rotating claims must equal the full pot; burial/savings claims must fit the vault |
| `approve_claim` | member | one `Approval` PDA per (claim, member), so a second approval fails at account init |
| `execute_payout` | anyone | turn order, cycle completeness, k-of-n quorum, unlock time, mint and beneficiary checks, then a signed CPI transfer out of the vault |

## Architecture

```
Member (Pollar wallet, Phantom, or any wallet adapter)
        |
   @stoki/sdk  : createStokvel(policy) / addMember / sealRoster / contribute
        |        / proposeClaim / approve / execute / fetch
        |
  Anchor program (Rust, Solana devnet)
   |- Stokvel PDA   (policy: kind, contribution, period, quorum, mint, unlock_ts, cycle)
   |- Member PDA    (role: Member | Treasurer, index = turn order, cycles paid)
   |- Vault         (token account owned by the Stokvel PDA)
   |- Claim PDA     (beneficiary, amount, approvals, executed)
   |- Approval PDA  (claim, member) — the duplicate-approval guard
Off-chain: name <-> pubkey mapping, held by the integrating app (never on-chain)
```

## The SDK

```ts
import { Connection, PublicKey } from "@solana/web3.js";
import { Stokvel, pollarSender, STOKVEL_IDL } from "@stoki/sdk";

const cfg = {
  connection: new Connection("https://api.devnet.solana.com", "confirmed"),
  programId: new PublicKey("3JVzUuWfEeohApbvRRrwG8o5cSU9cNRnq8Q6YQ7mR6uU"),
  idl: STOKVEL_IDL,
  wallet,                          // the signed-in wallet's public key
  send: pollarSender(pollar),      // or anchorSender(provider)
};

// 1. Encode the constitution. The SDK validates it before it reaches the chain.
const stokvel = await Stokvel.create({
  ...cfg,
  policy: {
    kind: "rotating",
    contribution: 10,              // 10 USDC
    decimals: 6,
    periodDays: 30,
    approvalsRequired: 1,
    memberCount: 3,
    mint: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU", // devnet USDC
  },
});

// 2. Fix the roster, then let everyone pay in.
await stokvel.addMember(memberTwo);
await stokvel.addMember(memberThree);
await stokvel.sealRoster();
await stokvel.contribute();

// 3. Rotating payout: full pot, right beneficiary, complete cycle.
await stokvel.proposeClaim({
  claimId: 0,
  beneficiary: memberTwo,
  amountRaw: 30_000_000n,          // 30 USDC
});
await stokvel.execute(0);          // permissionless; the program decides

// 4. Read state for your own UI.
const { members, claims } = {
  members: await stokvel.fetchMembers(),
  claims: await stokvel.fetchClaims(),
};
```

The SDK ships `STOKVEL_IDL`, so an app never pastes a program IDL. It normalises the pre-0.30 IDL shape that Solana Playground emits (`{ defined: "Kind" }`, `"publicKey"`, implicit discriminators) into what Anchor 0.30 expects, and it injects the program ID explicitly.

## Paying with Pollar

The demo signs every transaction through Pollar, so a member signs in with email or Google and never handles a seed phrase. Pollar's `callProgram` is the only signing surface we need: it compiles the transaction, sets the fee payer, and signs it with the user's managed Solana wallet.

```ts
import { usePollar } from "@pollar/react";
import { Stokvel, pollarSender, STOKVEL_IDL } from "@stoki/sdk";

const { getClient, wallets } = usePollar();
const solana = wallets.find((w) => w.chain === "SOLANA");

const stokvel = await Stokvel.create({
  connection,
  programId,
  idl: STOKVEL_IDL,
  wallet: new PublicKey(solana.address),
  send: pollarSender(getClient()),   // -> client.solana.callProgram({ instructions })
  policy,
});
```

`pollarSender` maps Pollar's `SubmitOutcome` onto the SDK's `send()` contract: a `success` returns the signature, `error` throws with Pollar's code and details, and `cosign_pending` is reported as "waiting for device approval" rather than silently swallowed.

> **Version note.** Solana program calls (`client.solana.callProgram`) land in `@pollar/core` 0.12.1. At the time of writing the registry's `latest` is 0.12.0, which only has Solana *payments*, so `app/package.json` pins both Pollar packages to `0.12.1-rc.32`. Bump them together once 0.12.1 is stable.

### Dashboard setup (click by click)

1. **Create the app.** In the [Pollar dashboard](https://dashboard.pollar.xyz), create an app. Leave it in **Test mode** — Test mode is Solana devnet.
2. **Enable Solana.** Go to **Wallets → Settings**. Under **Chains**, enable **Solana**. Set **Starting balance** to `0.05` SOL so a new social-login wallet can pay rent on the accounts `create_stokvel` opens.
3. **Allow the program.** Go to **Wallets → Signing rules → Solana** and add a row:
   - **Program id:** `3JVzUuWfEeohApbvRRrwG8o5cSU9cNRnq8Q6YQ7mR6uU`
   - **Instruction names:** on Test mode you can turn on **Allow every instruction**. On a live app, load the IDL and tick `create_stokvel`, `add_member`, `seal_roster`, `contribute`, `propose_claim`, `approve_claim`, `execute_payout`.
   - **Spend limits:** add the devnet USDC mint `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` with `100000000` (100 USDC in base units), and `SOL` with `50000000` (0.05 SOL) for rent.
   - **Pay the network fee:** on. **Also pay the rent:** off (the member's starting balance covers it).
4. **Copy the publishable key.** **Settings → API keys → Publishable key**, then put it in `app/.env.local`:

   ```bash
   NEXT_PUBLIC_POLLAR_KEY=pub_testnet_...
   ```

5. **Fund a test wallet.** Sign in to the demo, copy the Solana address from the header, and mint devnet USDC at [faucet.circle.com](https://faucet.circle.com/) (choose Solana). The faucet creates the associated token account.

**Expected refusals.** If a rule is missing, Pollar refuses before anything is signed:

| Code | Fix |
|---|---|
| `SOLANA_PROGRAM_NO_POLICY` | Add the program row under Signing rules → Solana |
| `SOLANA_PROGRAM_INSTRUCTION_NOT_ALLOWED` | Add the instruction, or allow every instruction on Test mode |
| `SOLANA_PROGRAM_SPEND_EXCEEDED` | Raise the USDC or SOL spend limit for the row |
| `SOLANA_PROGRAM_CHANGED` | The program was redeployed; confirm the new code on a live app |

## The demo app

`app/` is a Next.js app that walks the whole lifecycle against the deployed program:

1. **Sign in** with Pollar (email, Google, or a Solana wallet adapter).
2. **Create a stokvel.** Choose rotating / burial / savings, a USDC contribution, a cycle length, a quorum, and paste the other members' addresses. The app creates the pot, adds each member, and seals the roster.
3. **Contribute.** Each member pays the same amount into the program-owned vault. The pot card shows `n of m paid in` for the cycle.
4. **Take the pot.** For a rotating stokvel the app pre-fills the full pot and the member whose turn it is. `execute` is permissionless, so the treasurer does not have to be online.
5. **Watch a rule bite.** *Demo: pay the wrong member* proposes the pot to someone out of turn and then tries to execute it. The proposal succeeds (it is only a claim); the execution is rejected on-chain with `OutOfTurn`, and the error is printed in the activity log with its Anchor error code.

Because a rotating cycle needs two or more wallets, the demo expects you to sign out and sign in with a second account (a private window works) and load the same stokvel from **Created in this browser**. Any Solana wallet that Pollar supports can join the roster.

## Verifying the deployed program

The IDL in `idl/stokvel.json` is the single source of truth: `scripts/sync-idl.mjs` generates `sdk/src/idl.ts` from it, and the SDK normalises it at runtime.

```bash
cd sdk
npm test              # policy, PDA and instruction-building tests, offline
npm run verify:program  # checks the IDL against the live devnet binary
```

`verify:program` is read-only. It reads the program's `ProgramData`, checks that every account discriminator is present in the ELF, and simulates one transaction per instruction to confirm the discriminator dispatches to the expected handler (and that unknown bytes hit `InstructionFallbackNotFound`). It is how we confirmed the redeploy that introduced `seal_roster` and the claim flow.

## Security model

| Attack | Result |
|---|---|
| Treasurer executes a payout with no approvals | Rejected by the program |
| Same member approves twice | Rejected: the `Approval` PDA is `init`, so the second one fails |
| Non-member approves | Rejected: the `Member` PDA is derived from the signer |
| Payout to a different beneficiary or amount than the claim | Rejected |
| Out-of-turn rotating payout | Rejected |
| Rotating payout smaller than the pot | Rejected (`WrongAmount`) |
| Payout before the cycle is complete | Rejected (`CycleIncomplete`) |
| Savings payout before `unlock_ts` | Rejected (`SavingsLocked`) |
| Fake or mismatched PDA passed in | Rejected (seeds and bump validated) |
| Treasurer silently rewrites the roster after contributions start | Rejected: `seal_roster` freezes it |

These are covered by the program's checks and by the SDK tests plus the live dispatch verification above. **Known limit:** if a k-of-n majority of members collude, they can approve a payout. The threshold is part of the stokvel's own policy, so members choose it. Rotating stokvels do not need a quorum at all: the turn order is the rule.

## Privacy and POPIA

- **On-chain:** public keys, roles and amounts only. No names, phone numbers or ID numbers.
- **Off-chain:** the integrating app holds any name-to-key mapping and is responsible for its own hosting and cross-border obligations.
- **Deletion:** deleting the off-chain mapping de-identifies the on-chain record. On-chain data cannot be erased, and we do not claim otherwise.

## Setup

**Prerequisites:** Rust, Solana CLI, Anchor, Node 20+. On Windows, use WSL2.

```bash
git clone https://github.com/nyaks1/Stoki.git && cd Stoki

# Program
solana config set --url devnet
anchor build
anchor deploy                  # deploys to devnet

# SDK
cd sdk && npm install && npm run build && npm test

# Demo app
cd ../app
cp .env.local.example .env.local   # add your Pollar publishable key
npm install && npm run dev
```

Get devnet SOL with `solana airdrop 2` or at https://faucet.solana.com, and devnet USDC at https://faucet.circle.com. **Never commit keypair files.**

The program ID is fixed at `3JVzUuWfEeohApbvRRrwG8o5cSU9cNRnq8Q6YQ7mR6uU` in `src/lib.rs`. Redeploying to the same program ID keeps existing pots and the demo config valid.

### Run the demo in a browser

Solana Playground (`beta.solpg.io`) is the IDE for the **program** — it builds and deploys `src/lib.rs` and lets you call instructions from its client panel. It cannot host the Next.js app. The app runs in one of three places:

**Locally** (2 minutes):

```bash
cd app
npm install
cp .env.local.example .env.local     # paste your Pollar publishable key
npm run dev                          # http://localhost:3000
```

**Vercel** (gives you the public `[LIVE_DEMO_LINK]`):

1. Push the repo to GitHub, then **vercel.com → Add New → Project → Import** `nyaks1/Stoki`.
2. Set **Root Directory** to `app`. Framework preset stays **Next.js**.
3. Under **Environment Variables**, add `NEXT_PUBLIC_POLLAR_KEY` (the other values already have devnet defaults in `lib/config.ts`).
4. **Deploy**, then add the resulting `*.vercel.app` domain to your Pollar app's allowed origin/domain setting if the dashboard asks for one.

**GitHub Codespaces** (no local toolchain): open the repo in a Codespace, then run the three local commands above and forward port 3000.

Either way, the demo needs the Pollar dashboard configured first (see [Dashboard setup](#dashboard-setup-click-by-click)) and a wallet funded with devnet USDC, or the first `create_stokvel` call is refused before it is signed.


## Limitations (honest)

- Demo runs on **devnet** with a stand-in token. A retail rand stablecoin path does not exist yet: ZARU launched initially for institutional users only ([bne IntelliNews](https://www.intellinews.com/south-africa-s-zaru-stablecoin-launches-to-link-rand-with-global-digital-payments-423772/)).
- Not audited. Not for real funds.
- The program enforces the cycle *sequence*, not the calendar: `period_secs` is recorded and displayed, but there is no crank that opens or closes a cycle on a clock.
- Rotating pots need every member to contribute before anyone is paid, which is the point, but it means one non-paying member stalls the cycle.
- Stokvels holding large pots have regulatory obligations; the SDK does not replace them.
- No provider has yet confirmed they would integrate it.

## Roadmap

- **Ledger mode:** funds stay in a bank account; the SDK anchors contributions and approvals on-chain so a treasurer cannot silently rewrite the record. It detects rather than prevents, but works with SA rails today.
- Rand on/off-ramp once a retail path exists.
- Arrears and penalty rules from the constitution, plus grocery templates.
- A clock-driven crank for `period_secs`, and per-cycle deadlines.
- Third-party security review.
