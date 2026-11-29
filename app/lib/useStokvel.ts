"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Connection, PublicKey } from "@solana/web3.js";
import type {
  ClaimState,
  MemberState,
  PollarLike,
  StokvelKind,
  StokvelState,
} from "@stoki/sdk";
import {
  STOKVEL_IDL,
  Stokvel,
  kindFromAnchorEnum,
  pollarSender,
} from "@stoki/sdk";
import { PROGRAM_ID, RPC_ENDPOINT, USDC_DECIMALS, USDC_MINT } from "./config";
import { describeError, POLLAR_HINTS } from "./errors";
import { parseUnits, toUnixSeconds } from "./format";

export interface LogEntry {
  id: number;
  kind: "info" | "ok" | "error";
  text: string;
  signature?: string;
}

export interface CreateInput {
  kind: StokvelKind;
  /** Human USDC amount, e.g. "10" */
  contribution: string;
  periodDays: number;
  approvalsRequired: number;
  unlockAt?: string;
  memberAddresses: string[];
}

export interface Snapshot {
  state: StokvelState;
  members: Array<{ publicKey: PublicKey; account: MemberState }>;
  claims: Array<{ publicKey: PublicKey; account: ClaimState }>;
  vaultRaw: bigint;
}

const STORAGE_KEY = "stoki.stokvels.v1";
const connection = new Connection(RPC_ENDPOINT, "confirmed");

let logId = 0;

function readSaved(): Array<{ address: string; label: string }> {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function useStokvel(walletAddress: string | null, pollar: PollarLike | null) {
  const [stokvel, setStokvel] = useState<Stokvel | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [saved, setSaved] = useState<Array<{ address: string; label: string }>>([]);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    setSaved(readSaved());
    return () => {
      mounted.current = false;
    };
  }, []);

  const cfg = useMemo(() => {
    if (!walletAddress || !pollar) return null;
    return {
      connection,
      programId: PROGRAM_ID,
      idl: STOKVEL_IDL,
      wallet: new PublicKey(walletAddress),
      send: pollarSender(pollar),
    };
  }, [walletAddress, pollar]);

  // The instance is bound to one wallet; drop it when the user changes.
  useEffect(() => {
    setStokvel(null);
    setSnapshot(null);
  }, [walletAddress]);

  const push = useCallback((kind: LogEntry["kind"], text: string, signature?: string) => {
    if (!mounted.current) return;
    setLog((entries) => [{ id: ++logId, kind, text, signature }, ...entries].slice(0, 40));
  }, []);

  const fail = useCallback(
    (context: string, error: unknown) => {
      const message = describeError(error);
      const code = Object.keys(POLLAR_HINTS).find((key) => message.includes(key));
      push("error", code ? `${context} — ${POLLAR_HINTS[code]}` : `${context} — ${message}`);
    },
    [push]
  );

  const refresh = useCallback(async (target?: Stokvel | null) => {
    const instance = target ?? stokvel;
    if (!instance) return;
    const [state, members, claims] = await Promise.all([
      instance.fetch(),
      instance.fetchMembers(),
      instance.fetchClaims(),
    ]);
    let vaultRaw = 0n;
    try {
      const balance = await connection.getTokenAccountBalance(instance.vault);
      vaultRaw = BigInt(balance.value.amount);
    } catch {
      vaultRaw = 0n;
    }
    members.sort((a, b) => a.account.index - b.account.index);
    claims.sort((a, b) => Number(a.account.claimId) - Number(b.account.claimId));
    if (mounted.current) setSnapshot({ state, members, claims, vaultRaw });
  }, [stokvel]);

  useEffect(() => {
    if (!stokvel) return;
    refresh(stokvel).catch((error) => fail("Could not read the stokvel", error));
    const timer = setInterval(() => {
      refresh(stokvel).catch(() => undefined);
    }, 15_000);
    return () => clearInterval(timer);
  }, [stokvel, refresh, fail]);

  const remember = useCallback((address: string, label: string) => {
    const next = [{ address, label }, ...readSaved().filter((entry) => entry.address !== address)].slice(0, 12);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setSaved(next);
  }, []);

  const run = useCallback(
    async (label: string, action: () => Promise<string | void>) => {
      setBusy(label);
      try {
        const signature = await action();
        if (typeof signature === "string") {
          push("ok", label, signature);
        } else {
          push("ok", label);
        }
        return true;
      } catch (error) {
        fail(label, error);
        return false;
      } finally {
        if (mounted.current) setBusy(null);
      }
    },
    [fail, push]
  );

  const create = useCallback(
    async (input: CreateInput) => {
      if (!cfg) return;
      await run("Create stokvel", async () => {
        const policy = {
          kind: input.kind,
          contribution: Number(input.contribution),
          decimals: USDC_DECIMALS,
          periodDays: input.periodDays,
          approvalsRequired: input.approvalsRequired,
          memberCount: input.memberAddresses.length + 1,
          mint: USDC_MINT,
          unlockTimestamp:
            input.kind === "savings" && input.unlockAt
              ? toUnixSeconds(input.unlockAt)
              : undefined,
        };

        const created = await Stokvel.create({ ...cfg, policy, id: Date.now() });
        setStokvel(created);

        for (const raw of input.memberAddresses) {
          await created.addMember(new PublicKey(raw.trim()));
          push("ok", `Added member ${raw.trim().slice(0, 4)}…${raw.trim().slice(-4)}`);
        }

        if (input.memberAddresses.length > 0) {
          await created.sealRoster();
          push("ok", "Roster sealed — the turn order is now fixed");
        }

        remember(created.address.toBase58(), `${input.kind} · ${input.contribution} USDC`);
        await refresh(created);
        return undefined;
      });
    },
    [cfg, push, refresh, remember, run]
  );

  const load = useCallback(
    async (address: string) => {
      if (!cfg) return;
      await run("Load stokvel", async () => {
        const loaded = await Stokvel.load(cfg, new PublicKey(address.trim()));
        setStokvel(loaded);
        await refresh(loaded);
        return undefined;
      });
    },
    [cfg, refresh, run]
  );

  const addMember = useCallback(
    async (address: string) => {
      if (!stokvel) return;
      await run("Add member", async () => {
        const signature = await stokvel.addMember(new PublicKey(address.trim()));
        await refresh();
        return signature;
      });
    },
    [refresh, run, stokvel]
  );

  const seal = useCallback(async () => {
    if (!stokvel) return;
    await run("Seal roster", async () => {
      const signature = await stokvel.sealRoster();
      await refresh();
      return signature;
    });
  }, [refresh, run, stokvel]);

  const contribute = useCallback(async () => {
    if (!stokvel) return;
    await run("Contribute", async () => {
      const signature = await stokvel.contribute();
      await refresh();
      return signature;
    });
  }, [refresh, run, stokvel]);

  const propose = useCallback(
    async (beneficiary: string, amount: string) => {
      if (!stokvel || !snapshot) return;
      const claimId = snapshot.state.claimCount;
      await run("Propose claim", async () => {
        const signature = await stokvel.proposeClaim({
          claimId,
          beneficiary: new PublicKey(beneficiary.trim()),
          amountRaw: parseUnits(amount, USDC_DECIMALS),
        });
        await refresh();
        return signature;
      });
    },
    [refresh, run, snapshot, stokvel]
  );

  const approve = useCallback(
    async (claimId: bigint | number) => {
      if (!stokvel) return;
      await run(`Approve claim #${claimId}`, async () => {
        const signature = await stokvel.approve(claimId);
        await refresh();
        return signature;
      });
    },
    [refresh, run, stokvel]
  );

  const execute = useCallback(
    async (claimId: bigint | number) => {
      if (!stokvel) return;
      await run(`Execute claim #${claimId}`, async () => {
        const signature = await stokvel.execute(claimId);
        await refresh();
        return signature;
      });
    },
    [refresh, run, stokvel]
  );

  /**
   * Guardrail demo: propose the rotating payout to the wrong member, then try
   * to execute it. Both calls are rejected on-chain — nothing is ever sent to
   * a member who is not next in line.
   */
  const demoOutOfTurn = useCallback(async () => {
    if (!stokvel || !snapshot) return;
    const { state, members } = snapshot;
    if (kindFromAnchorEnum(state.kind) !== "rotating") {
      push("error", "The out-of-turn demo only applies to rotating stokvels");
      return;
    }
    if (members.length < 2) {
      push("error", "Add at least two members first");
      return;
    }
    const turn = state.cycle % state.memberCount;
    const wrong = members.find((entry) => entry.account.index !== turn);
    if (!wrong) {
      push("error", "No member is out of turn right now");
      return;
    }

    const pot = state.contribution.muln(state.memberCount);
    const claimId = state.claimCount;

    const proposed = await run(`Propose payout to the wrong member (index ${wrong.account.index})`, async () => {
      const signature = await stokvel.proposeClaim({
        claimId,
        beneficiary: wrong.account.wallet,
        amountRaw: BigInt(pot.toString()),
      });
      await refresh();
      return signature;
    });
    if (!proposed) return;

    await run("Execute the out-of-turn payout (must be rejected)", async () => {
      const signature = await stokvel.execute(claimId);
      await refresh();
      return signature;
    });
  }, [push, refresh, run, snapshot, stokvel]);

  return {
    stokvel,
    snapshot,
    busy,
    log,
    saved,
    create,
    load,
    addMember,
    seal,
    contribute,
    propose,
    approve,
    execute,
    demoOutOfTurn,
    refresh: () => refresh(),
    clearLog: () => setLog([]),
  };
}
