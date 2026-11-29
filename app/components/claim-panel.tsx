"use client";

import { useEffect, useState } from "react";
import { Connection, PublicKey } from "@solana/web3.js";
import { deriveApprovalPda, kindFromAnchorEnum } from "@stoki/sdk";
import type { Snapshot } from "../lib/useStokvel";
import { PROGRAM_ID, RPC_ENDPOINT, USDC_DECIMALS } from "../lib/config";
import { formatUnits, shortKey } from "../lib/format";

const connection = new Connection(RPC_ENDPOINT, "confirmed");

export function ClaimPanel({
  snapshot,
  self,
  busy,
  onPropose,
  onApprove,
  onExecute,
  onDemoOutOfTurn,
}: {
  snapshot: Snapshot;
  self: string | null;
  busy: string | null;
  onPropose: (beneficiary: string, amount: string) => Promise<void>;
  onApprove: (claimId: bigint | number) => Promise<void>;
  onExecute: (claimId: bigint | number) => Promise<void>;
  onDemoOutOfTurn: () => Promise<void>;
}) {
  const { state, members, claims } = snapshot;
  const kind = kindFromAnchorEnum(state.kind);
  const contribution = BigInt(state.contribution.toString());
  const pot = contribution * BigInt(state.memberCount);
  const turn = state.memberCount > 0 ? state.cycle % state.memberCount : 0;
  const nextBeneficiary = members.find((entry) => entry.account.index === turn)?.account.wallet;

  const [beneficiary, setBeneficiary] = useState("");
  const [amount, setAmount] = useState("");
  const [approvedByMe, setApprovedByMe] = useState<Set<string>>(new Set());

  const nextBeneficiaryKey = nextBeneficiary?.toBase58() ?? "";
  const potLabel = formatUnits(pot, USDC_DECIMALS);

  useEffect(() => {
    if (kind === "rotating") {
      setBeneficiary(nextBeneficiaryKey);
      setAmount(potLabel);
    }
  }, [kind, nextBeneficiaryKey, potLabel]);

  useEffect(() => {
    if (!self) {
      setApprovedByMe(new Set());
      return;
    }
    let cancelled = false;
    const owner = new PublicKey(self);
    const read = async () => {
      const pending = claims.filter((entry) => !entry.account.executed);
      if (pending.length === 0) {
        if (!cancelled) setApprovedByMe(new Set());
        return;
      }
      const infos = await connection.getMultipleAccountsInfo(
        pending.map((entry) => deriveApprovalPda(PROGRAM_ID, entry.publicKey, owner)[0])
      );
      if (cancelled) return;
      const next = new Set<string>();
      infos.forEach((info, index) => {
        if (info) next.add(pending[index].publicKey.toBase58());
      });
      setApprovedByMe(next);
    };
    read().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [claims, self]);

  const cycleComplete = state.cycleContributions === state.memberCount;
  const proposeHint =
    kind === "rotating"
      ? cycleComplete
        ? `Full pot, and the beneficiary is member #${turn}.`
        : `Waiting for ${state.memberCount - state.cycleContributions} more contribution(s) before the pot is whole.`
      : `The beneficiary must be named exactly, hold this mint already, and the vault must cover the amount.`;

  return (
    <div className="card">
      <h2>Claims &amp; payouts</h2>
      <p className="sub">
        {kind === "rotating"
          ? "A rotating payout must equal one full pot and go to the member whose turn it is. Anyone may execute it once the cycle is complete."
          : "Any member can propose a payout. It moves only when the quorum approves, and the unlock date has passed for savings."}
      </p>

      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div className="field">
          <label htmlFor="beneficiary">Beneficiary</label>
          <input
            id="beneficiary"
            value={beneficiary}
            onChange={(event) => setBeneficiary(event.target.value)}
            disabled={kind === "rotating"}
            placeholder="Solana address"
          />
        </div>
        <div className="field">
          <label htmlFor="amount">Amount (USDC)</label>
          <input
            id="amount"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            disabled={kind === "rotating"}
            inputMode="decimal"
          />
        </div>
      </div>

      <div className="row">
        <button
          onClick={() => onPropose(beneficiary, amount)}
          disabled={Boolean(busy) || !beneficiary || !amount}
        >
          {busy === "Propose claim" ? "Proposing…" : "Propose claim"}
        </button>
        <span className="mono" style={{ color: "var(--muted)" }}>
          {proposeHint}
        </span>
      </div>

      {kind === "rotating" && (
        <div className="row" style={{ marginTop: 12 }}>
          <button className="ghost" onClick={onDemoOutOfTurn} disabled={Boolean(busy) || !cycleComplete}>
            Demo: pay the wrong member
          </button>
          <span className="mono" style={{ color: "var(--muted)" }}>
            proposes the pot to someone out of turn, then tries to execute it
          </span>
        </div>
      )}

      <table style={{ marginTop: 18 }}>
        <thead>
          <tr>
            <th>#</th>
            <th>Beneficiary</th>
            <th>Amount</th>
            <th>Approvals</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {claims.length === 0 && (
            <tr>
              <td colSpan={6} style={{ color: "var(--muted)" }}>
                No claims yet.
              </td>
            </tr>
          )}
          {claims.map((entry) => {
            const claim = entry.account;
            const id = claim.claimId;
            const key = entry.publicKey.toBase58();
            const approved = approvedByMe.has(key);
            return (
              <tr key={key}>
                <td className="mono">{id.toString()}</td>
                <td className="mono">{shortKey(claim.beneficiary.toBase58(), 6)}</td>
                <td className="mono">{formatUnits(BigInt(claim.amount.toString()), USDC_DECIMALS)}</td>
                <td className="mono">
                  {kind === "rotating" ? "—" : `${claim.approvals}/${state.approvalsRequired}`}
                </td>
                <td>
                  <span className={`badge ${claim.executed ? "" : "muted"}`}>
                    {claim.executed ? "paid" : "open"}
                  </span>
                </td>
                <td>
                  {!claim.executed && (
                    <div className="row">
                      {kind !== "rotating" && (
                        <button
                          className="ghost"
                          onClick={() => onApprove(id)}
                          disabled={Boolean(busy) || approved}
                        >
                          {approved ? "Approved" : "Approve"}
                        </button>
                      )}
                      <button onClick={() => onExecute(id)} disabled={Boolean(busy)}>
                        Execute
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
