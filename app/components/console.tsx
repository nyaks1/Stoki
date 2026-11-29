"use client";

import { usePollar } from "@pollar/react";
import type { PollarLike } from "@stoki/sdk";
import { Activity } from "./activity";
import { ClaimPanel } from "./claim-panel";
import { CreateCard } from "./create-card";
import { PotPanel } from "./pot-panel";
import { WalletBar, useWalletBalances } from "./wallet-bar";
import { useStokvel } from "../lib/useStokvel";
import { PROGRAM_ID } from "../lib/config";

export function Console() {
  const pollar = usePollar();

  // `getClient()` returns the singleton the provider built; guard the cold start
  // where the remote app config has not resolved yet.
  let client: PollarLike | null = null;
  try {
    client = pollar.getClient() as unknown as PollarLike;
  } catch {
    client = null;
  }

  const solanaWallet = pollar.wallets.find((wallet) => wallet.chain === "SOLANA");
  const address = solanaWallet?.address ?? null;

  const balances = useWalletBalances(address);
  const app = useStokvel(address, address ? client : null);

  const signedIn = pollar.isAuthenticated && Boolean(address);

  return (
    <main className="shell">
      <WalletBar address={address} sol={balances.sol} usdc={balances.usdc} refresh={balances.refresh} />

      {!signedIn && (
        <div className="grid">
          <div className="card">
            <h2>A stokvel you cannot cheat</h2>
            <p className="sub">
              Stoki puts the rules of a savings club into an Anchor program on Solana: who pays, how
              much, whose turn it is to take the pot, and how many signatures a claim needs. The
              treasurer cannot skip a member, change the amount, or take the money early.
            </p>
            <ol className="steps">
              <li>Sign in with email or Google. Pollar creates a Solana wallet for you, no seed phrase.</li>
              <li>Create a rotating stokvel and add the other members&apos; addresses.</li>
              <li>Everyone pays the same contribution into a program-owned vault.</li>
              <li>Once the cycle is whole, the pot goes to the member whose turn it is.</li>
              <li>Try to pay the wrong member: the program rejects it, and the demo shows you the error.</li>
            </ol>
          </div>

          <div className="card">
            <h2>What runs where</h2>
            <dl className="kv">
              <dt>Program</dt>
              <dd>{PROGRAM_ID.toBase58()}</dd>
              <dt>Network</dt>
              <dd>Solana devnet</dd>
              <dt>Token</dt>
              <dd>Devnet USDC (6 decimals)</dd>
              <dt>Signing</dt>
              <dd>Pollar callProgram, one call per action</dd>
              <dt>SDK</dt>
              <dd>@stoki/sdk — PDAs, policy, instruction builders</dd>
            </dl>
            <div className="notice">
              This demo needs at least two wallets to show a full rotating cycle. Sign in with one
              email, add a second address you control (another email in a private window works), then
              switch between them to contribute.
            </div>
          </div>
        </div>
      )}

      {signedIn && (
        <div className="grid">
          {!app.stokvel && (
            <CreateCard
              self={address}
              busy={app.busy}
              saved={app.saved}
              onCreate={app.create}
              onLoad={app.load}
            />
          )}

          {app.stokvel && app.snapshot && (
            <>
              <PotPanel
                address={app.stokvel.address.toBase58()}
                snapshot={app.snapshot}
                self={address}
                busy={app.busy}
                onContribute={app.contribute}
                onSeal={app.seal}
                onAddMember={app.addMember}
              />
              <ClaimPanel
                snapshot={app.snapshot}
                self={address}
                busy={app.busy}
                onPropose={app.propose}
                onApprove={app.approve}
                onExecute={app.execute}
                onDemoOutOfTurn={app.demoOutOfTurn}
              />
            </>
          )}

          {app.stokvel && !app.snapshot && (
            <div className="card">
              <h2>Reading the stokvel…</h2>
              <p className="sub">Fetching the on-chain accounts.</p>
            </div>
          )}

          <Activity log={app.log} onClear={app.clearLog} />

          {app.stokvel && (
            <div className="card">
              <h2>Switch wallet</h2>
              <p className="sub">
                Each Pollar account gets its own Solana wallet. Sign out and sign in with the next
                member&apos;s email to contribute as them, then load the stokvel again from
                &ldquo;Created in this browser&rdquo;.
              </p>
              <button className="ghost" onClick={pollar.logout}>
                Sign out
              </button>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
