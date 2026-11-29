"use client";

import { useCallback, useEffect, useState } from "react";
import { Connection, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { usePollar } from "@pollar/react";
import {
  ADDRESS_EXPLORER,
  FAUCET_URL,
  RPC_ENDPOINT,
  USDC_DECIMALS,
  USDC_MINT,
} from "../lib/config";
import { formatUnits, shortKey } from "../lib/format";

const connection = new Connection(RPC_ENDPOINT, "confirmed");

export interface WalletState {
  address: string | null;
  sol: number | null;
  usdc: bigint | null;
  refresh: () => void;
}

/** Polls the connected Solana wallet's SOL and devnet-USDC balances. */
export function useWalletBalances(address: string | null) {
  const [sol, setSol] = useState<number | null>(null);
  const [usdc, setUsdc] = useState<bigint | null>(null);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    if (!address) {
      setSol(null);
      setUsdc(null);
      return;
    }
    let cancelled = false;
    const owner = new PublicKey(address);

    const read = async () => {
      const [lamports, ata] = await Promise.all([
        connection.getBalance(owner).catch(() => 0),
        getAssociatedTokenAddressSync(USDC_MINT, owner),
      ]);
      const token = await connection.getTokenAccountBalance(ata).catch(() => null);
      if (cancelled) return;
      setSol(lamports / 1e9);
      setUsdc(token ? BigInt(token.value.amount) : 0n);
    };

    read();
    const timer = setInterval(read, 20_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [address, tick]);

  return { sol, usdc, refresh };
}

export function WalletBar({ address, sol, usdc, refresh }: WalletState) {
  const { isAuthenticated, verified, openLoginModal, openReceiveModal, logout } = usePollar();

  if (!isAuthenticated) {
    return (
      <div className="topbar">
        <div className="brand">
          <h1>Stoki</h1>
          <span>rules-bound stokvels on Solana</span>
        </div>
        <button onClick={openLoginModal}>Sign in with Pollar</button>
      </div>
    );
  }

  return (
    <div className="topbar">
      <div className="brand">
        <h1>Stoki</h1>
        <span>rules-bound stokvels on Solana</span>
      </div>

      <div className="row">
        {address ? (
          <>
            <span className="badge muted" title={address}>
              {shortKey(address)}
            </span>
            <span className="mono" title="SOL balance">
              {sol === null ? "…" : `${sol.toFixed(3)} SOL`}
            </span>
            <span className="mono" title="Devnet USDC balance">
              {usdc === null ? "…" : `${formatUnits(usdc, USDC_DECIMALS)} USDC`}
            </span>
            <button className="ghost" onClick={() => openReceiveModal({ chain: "SOLANA" })}>
              Receive
            </button>
            <button className="ghost" onClick={refresh}>
              Refresh
            </button>
          </>
        ) : (
          <span className="badge muted">No Solana wallet yet</span>
        )}
        <button className="ghost" onClick={logout}>
          Sign out
        </button>
      </div>

      {address && (usdc === null || usdc === 0n) && (
        <div className="notice" style={{ flexBasis: "100%" }}>
          No devnet USDC in this wallet yet. Mint some at{" "}
          <a href={FAUCET_URL} target="_blank" rel="noreferrer">
            faucet.circle.com
          </a>{" "}
          (choose Solana, then paste{" "}
          <a href={ADDRESS_EXPLORER(address)} target="_blank" rel="noreferrer">
            {address}
          </a>
          ). The faucet creates the token account for you.
        </div>
      )}

      {!verified && <div className="notice" style={{ flexBasis: "100%" }}>Confirming your session…</div>}
    </div>
  );
}
