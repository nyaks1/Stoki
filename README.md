<!-- Before submitting: replace [PROGRAM_ID], [VIDEO_LINK] and [LIVE_DEMO_LINK] with real values. -->

# Stoki

**A rules-bound pooled-payout primitive for South African stokvel apps, built on Solana.**

Existing stokvel apps plug in our SDK, encode their stokvel's constitution as an on-chain policy, and every member gets an independent, live view of the pot. Money leaves the vault only when the policy says so. There is no withdraw button for a treasurer to abuse.

> Hackathon: Dev3pack Global Hackathon (27-29 Nov 2026) | Tracks: Best App Overall on Solana, Dev3pack South Africa Local Track

| | |
|---|---|
| **Devnet program ID** | `[PROGRAM_ID]` ([view on Solana Explorer](https://explorer.solana.com/address/[PROGRAM_ID]?cluster=devnet)) |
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

One policy schema, several behaviours:

| Template | Payout rule enforced on-chain |
|---|---|
| **Rotating** | Pot goes to the member whose turn it is, only once all contributions for the cycle are in |
| **Burial** | A claim is raised for a beneficiary; payout executes only after k-of-n member approvals |
| **Savings / Grocery** | Planned, not built yet: funds locked until a set date, then released pro-rata |

**Key design rule:** the program has **no `withdraw` instruction**. `execute_payout` is permissionless and moves funds only if every policy check passes. The treasurer role can propose, but can never move funds alone.

## Architecture

```
Member (wallet adapter)
        |
   TypeScript SDK : createStokvel(policy) / contribute / propose / approve / execute
        |
  Anchor program (Rust, Solana devnet)
   |- Stokvel PDA   (policy: kind, amount, period, k-of-n threshold, mint)
   |- Member PDA    (role: Member | Treasurer, cycles paid)
   |- Vault         (token account owned by a program PDA)
   |- Claim PDA     (beneficiary, amount, approvals, executed)
Off-chain: name <-> pubkey mapping, held by the integrating app (never on-chain)
```

## Integrating the SDK (the shovel)

```ts
import { Stokvel } from "@stoki/sdk";

const stokvel = await Stokvel.create(connection, wallet, {
  kind: "burial",
  contribution: 100,      // tokens per period
  periodDays: 30,
  approvalsRequired: 3,   // k-of-n for claims
});

await stokvel.contribute();
await stokvel.proposeClaim({ beneficiary, amount });
await stokvel.approve(claimId);
await stokvel.execute(claimId);   // only succeeds if policy checks pass
```

## Security model

| Attack | Result |
|---|---|
| Treasurer executes a payout with no approvals | Rejected by the program |
| Same member approves twice | Rejected |
| Non-member approves | Rejected |
| Payout to a different beneficiary or amount than the claim | Rejected |
| Out-of-turn rotating payout | Rejected |
| Fake or mismatched PDA passed in | Rejected (seeds and bump validated) |

These are covered by negative tests (`anchor test`). **Known limit:** if a k-of-n majority of members collude, they can approve a payout. The threshold is part of the stokvel's own policy, so members choose it.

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
anchor test                    # runs the negative security tests
anchor deploy                  # deploys to devnet

# SDK
cd sdk && npm install && npm run build

# Demo app
cd ../app && npm install && npm run dev
```

Get devnet SOL with `solana airdrop 2` or at https://faucet.solana.com. **Never commit keypair files.**

## Limitations (honest)

- Demo runs on **devnet** with a stand-in token. A retail rand stablecoin path does not exist yet: ZARU launched initially for institutional users only ([bne IntelliNews](https://www.intellinews.com/south-africa-s-zaru-stablecoin-launches-to-link-rand-with-global-digital-payments-423772/)).
- Not audited. Not for real funds.
- Stokvels holding large pots have regulatory obligations; the SDK does not replace them.
- No provider has yet confirmed they would integrate it.

## Roadmap

- **Ledger mode:** funds stay in a bank account; the SDK anchors contributions and approvals on-chain so a treasurer cannot silently rewrite the record. It detects rather than prevents, but works with SA rails today.
- Rand on/off-ramp once a retail path exists.
- Savings and grocery templates, arrears and penalty rules from the constitution.
- Third-party security review.
