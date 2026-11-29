"use client";

import { useState } from "react";
import { kindFromAnchorEnum } from "@stoki/sdk";
import type { Snapshot } from "../lib/useStokvel";
import { ADDRESS_EXPLORER, USDC_DECIMALS } from "../lib/config";
import { formatUnits, shortKey } from "../lib/format";

function roleOf(role: Record<string, unknown>): string {
  return Object.keys(role)[0] ?? "member";
}

export function PotPanel({
  address,
  snapshot,
  self,
  busy,
  onContribute,
  onSeal,
  onAddMember,
}: {
  address: string;
  snapshot: Snapshot;
  self: string | null;
  busy: string | null;
  onContribute: () => Promise<void>;
  onSeal: () => Promise<void>;
  onAddMember: (address: string) => Promise<void>;
}) {
  const [newMember, setNewMember] = useState("");
  const { state, members, vaultRaw } = snapshot;

  const kind = kindFromAnchorEnum(state.kind);
  const contribution = BigInt(state.contribution.toString());
  const pot = contribution * BigInt(state.memberCount);
  const paid = state.cycleContributions;
  const turn = state.memberCount > 0 ? state.cycle % state.memberCount : 0;
  const me = self ? members.find((entry) => entry.account.wallet.toBase58() === self) : undefined;
  const iPaid = me ? me.account.lastContributedCycle === state.cycle : false;
  const isTreasurer = self !== null && state.authority.toBase58() === self;

  const contributeHint = !state.sealed
    ? "The roster must be sealed before anyone can pay in."
    : !me
      ? "You are not a member of this stokvel."
      : iPaid
        ? "You already contributed this cycle."
        : `Sends ${formatUnits(contribution, USDC_DECIMALS)} USDC from your wallet to the vault.`;

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <h2>Pot</h2>
          <p className="sub" style={{ marginBottom: 0 }}>
            <span className="badge">{kind}</span>{" "}
            <span className={`badge ${state.sealed ? "" : "muted"}`}>
              {state.sealed ? "roster sealed" : "roster open"}
            </span>
          </p>
        </div>
        <a
          className="mono"
          href={ADDRESS_EXPLORER(address)}
          target="_blank"
          rel="noreferrer"
          title={address}
        >
          {shortKey(address, 6)}
        </a>
      </div>

      <dl className="kv" style={{ marginTop: 16 }}>
        <dt>Stokvel id</dt>
        <dd>{state.id.toString()}</dd>
        <dt>Treasurer</dt>
        <dd>{shortKey(state.authority.toBase58(), 6)}</dd>
        <dt>Mint</dt>
        <dd>{shortKey(state.mint.toBase58(), 6)}</dd>
        <dt>Contribution</dt>
        <dd>{formatUnits(contribution, USDC_DECIMALS)} USDC</dd>
        <dt>Cycle pot</dt>
        <dd>{formatUnits(pot, USDC_DECIMALS)} USDC</dd>
        <dt>Vault</dt>
        <dd>{formatUnits(vaultRaw, USDC_DECIMALS)} USDC</dd>
        <dt>Cycle</dt>
        <dd>
          {state.cycle} · {paid}/{state.memberCount} paid in
        </dd>
        <dt>Approvals</dt>
        <dd>{kind === "rotating" ? "not used (turn order decides)" : `${state.approvalsRequired} of ${state.memberCount}`}</dd>
        <dt>Period</dt>
        <dd>{Number(state.periodSecs.toString()) / 86_400} days</dd>
      </dl>

      <div
        style={{
          height: 6,
          background: "var(--panel-2)",
          borderRadius: 999,
          overflow: "hidden",
          margin: "14px 0",
        }}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={state.memberCount}
        aria-valuenow={paid}
        aria-label={`${paid} of ${state.memberCount} members have contributed this cycle`}
      >
        <div
          style={{
            width: `${state.memberCount ? (paid / state.memberCount) * 100 : 0}%`,
            height: "100%",
            background: "var(--accent)",
            transition: "width 240ms ease",
          }}
        />
      </div>

      <div className="row">
        <button onClick={onContribute} disabled={Boolean(busy) || !state.sealed || !me || iPaid}>
          {busy === "Contribute" ? "Signing…" : "Contribute"}
        </button>
        <span className="mono" style={{ color: "var(--muted)" }}>
          {contributeHint}
        </span>
      </div>

      {!state.sealed && isTreasurer && (
        <div className="row" style={{ marginTop: 12 }}>
          <input
            value={newMember}
            onChange={(event) => setNewMember(event.target.value)}
            placeholder="Member wallet address"
            style={{ flex: 1 }}
          />
          <button
            className="ghost"
            disabled={Boolean(busy) || !newMember}
            onClick={async () => {
              await onAddMember(newMember);
              setNewMember("");
            }}
          >
            Add member
          </button>
          <button onClick={onSeal} disabled={Boolean(busy) || state.memberCount < 2}>
            {busy === "Seal roster" ? "Sealing…" : "Seal roster"}
          </button>
        </div>
      )}

      <table style={{ marginTop: 18 }}>
        <thead>
          <tr>
            <th>#</th>
            <th>Member</th>
            <th>Role</th>
            <th>Cycles paid</th>
            <th>This cycle</th>
            <th>Turn</th>
          </tr>
        </thead>
        <tbody>
          {members.map((entry) => {
            const wallet = entry.account.wallet.toBase58();
            const isTurn = kind === "rotating" && entry.account.index === turn;
            const paidThisCycle = entry.account.lastContributedCycle === state.cycle;
            return (
              <tr key={entry.publicKey.toBase58()}>
                <td className="mono">{entry.account.index}</td>
                <td className="mono">
                  {wallet === self ? <strong>{shortKey(wallet)} (you)</strong> : shortKey(wallet, 6)}
                </td>
                <td>{roleOf(entry.account.role)}</td>
                <td className="mono">{entry.account.cyclesPaid}</td>
                <td>
                  <span className={`badge ${paidThisCycle ? "" : "muted"}`}>
                    {paidThisCycle ? "paid" : "due"}
                  </span>
                </td>
                <td>{isTurn ? <span className="badge">next payout</span> : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
