"use client";

import { useMemo, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import type { StokvelKind } from "@stoki/sdk";
import type { CreateInput } from "../lib/useStokvel";
import { shortKey } from "../lib/format";

const KINDS: Array<{ value: StokvelKind; label: string; blurb: string }> = [
  {
    value: "rotating",
    label: "Rotating (stokvel)",
    blurb: "Everyone pays in each cycle; one member takes the whole pot, in a fixed turn order.",
  },
  {
    value: "burial",
    label: "Burial society",
    blurb: "Members approve a payout to a named beneficiary with k-of-n signatures.",
  },
  {
    value: "savings",
    label: "Locked savings",
    blurb: "Funds stay put until an unlock date, then k-of-n approvals release them.",
  },
];

function parseAddresses(raw: string, self: string | null): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const piece of raw.split(/[\s,;]+/)) {
    const value = piece.trim();
    if (!value) continue;
    const key = new PublicKey(value); // throws on invalid base58
    const encoded = key.toBase58();
    if (self && encoded === self) throw new Error("You are already the treasurer");
    if (seen.has(encoded)) throw new Error(`${shortKey(encoded)} is listed twice`);
    seen.add(encoded);
    out.push(encoded);
  }
  return out;
}

export function CreateCard({
  self,
  busy,
  saved,
  onCreate,
  onLoad,
}: {
  self: string | null;
  busy: string | null;
  saved: Array<{ address: string; label: string }>;
  onCreate: (input: CreateInput) => Promise<void>;
  onLoad: (address: string) => Promise<void>;
}) {
  const [kind, setKind] = useState<StokvelKind>("rotating");
  const [contribution, setContribution] = useState("10");
  const [periodDays, setPeriodDays] = useState("30");
  const [approvals, setApprovals] = useState("1");
  const [unlockAt, setUnlockAt] = useState("");
  const [members, setMembers] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [manual, setManual] = useState("");

  const parsed = useMemo(() => {
    try {
      return { addresses: parseAddresses(members, self), error: null as string | null };
    } catch (cause) {
      return { addresses: [], error: (cause as Error).message };
    }
  }, [members, self]);

  const disabled = Boolean(busy) || !self;

  const submit = async () => {
    setError(null);
    try {
      if (parsed.error) throw new Error(parsed.error);
      const amount = Number(contribution);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error("Contribution must be > 0");
      const days = Number(periodDays);
      if (!Number.isInteger(days) || days <= 0) throw new Error("Period must be a whole number of days");
      const quorum = Number(approvals);
      if (!Number.isInteger(quorum) || quorum < 1) throw new Error("Approvals must be at least 1");
      if (quorum > parsed.addresses.length + 1) {
        throw new Error("Approvals cannot exceed the number of members");
      }
      if (kind === "savings" && !unlockAt) throw new Error("Pick an unlock date");
      await onCreate({
        kind,
        contribution,
        periodDays: days,
        approvalsRequired: quorum,
        unlockAt: kind === "savings" ? unlockAt : undefined,
        memberAddresses: parsed.addresses,
      });
    } catch (cause) {
      setError((cause as Error).message);
    }
  };

  return (
    <div className="card">
      <h2>Create a stokvel</h2>
      <p className="sub">
        The policy — contribution, turn order, quorum, unlock date — is written to a program-owned
        account. Nobody, not even the treasurer, can change it afterwards.
      </p>

      <div className="field">
        <label htmlFor="kind">Kind</label>
        <select id="kind" value={kind} onChange={(event) => setKind(event.target.value as StokvelKind)}>
          {KINDS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <span className="mono" style={{ color: "var(--muted)" }}>
          {KINDS.find((option) => option.value === kind)?.blurb}
        </span>
      </div>

      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div className="field">
          <label htmlFor="contribution">Contribution (USDC)</label>
          <input
            id="contribution"
            inputMode="decimal"
            value={contribution}
            onChange={(event) => setContribution(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="period">Cycle length (days)</label>
          <input
            id="period"
            inputMode="numeric"
            value={periodDays}
            onChange={(event) => setPeriodDays(event.target.value)}
          />
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div className="field">
          <label htmlFor="approvals">
            {kind === "rotating" ? "Approvals (unused by rotating)" : "Approvals required"}
          </label>
          <input
            id="approvals"
            inputMode="numeric"
            value={approvals}
            onChange={(event) => setApprovals(event.target.value)}
            disabled={kind === "rotating"}
          />
        </div>
        {kind === "savings" && (
          <div className="field">
            <label htmlFor="unlock">Unlock at</label>
            <input
              id="unlock"
              type="datetime-local"
              value={unlockAt}
              onChange={(event) => setUnlockAt(event.target.value)}
            />
          </div>
        )}
      </div>

      <div className="field">
        <label htmlFor="members">Other members (one address per line)</label>
        <textarea
          id="members"
          rows={3}
          value={members}
          onChange={(event) => setMembers(event.target.value)}
          placeholder="Paste Solana addresses. You are added as treasurer automatically."
          style={{
            background: "var(--panel-2)",
            border: "1px solid var(--line)",
            borderRadius: 8,
            color: "var(--text)",
            padding: "9px 11px",
            fontFamily: "var(--mono)",
            fontSize: 12,
            width: "100%",
            resize: "vertical",
          }}
        />
        <span className="mono" style={{ color: parsed.error ? "var(--danger)" : "var(--muted)" }}>
          {parsed.error ?? `${parsed.addresses.length + (self ? 1 : 0)} members after creation`}
        </span>
      </div>

      <div className="row">
        <button onClick={submit} disabled={disabled}>
          {busy === "Create stokvel" ? "Creating…" : "Create stokvel"}
        </button>
        {parsed.addresses.length > 0 && (
          <span className="mono" style={{ color: "var(--muted)" }}>
            roster is sealed straight after the members are added
          </span>
        )}
      </div>

      {error && <div className="notice error">{error}</div>}

      <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "18px 0" }} />

      <div className="field">
        <label htmlFor="manual">Load an existing stokvel</label>
        <div className="row">
          <input
            id="manual"
            value={manual}
            onChange={(event) => setManual(event.target.value)}
            placeholder="Stokvel PDA address"
            style={{ flex: 1 }}
          />
          <button className="ghost" disabled={disabled || !manual} onClick={() => onLoad(manual)}>
            Load
          </button>
        </div>
      </div>

      {saved.length > 0 && (
        <div>
          <div className="field">
            <label>Created in this browser</label>
          </div>
          {saved.map((entry) => (
            <div className="row" key={entry.address} style={{ marginBottom: 6 }}>
              <button className="ghost" onClick={() => onLoad(entry.address)} disabled={disabled}>
                {entry.label}
              </button>
              <span className="mono" style={{ color: "var(--muted)" }}>
                {shortKey(entry.address, 6)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
