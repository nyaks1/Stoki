"use client";

import { useEffect, useState } from "react";
import { Console } from "../components/console";

export default function Page() {
  // Pollar reads browser storage on first render, so the console mounts only
  // after hydration. The shell is the same size, so nothing jumps.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted) {
    return (
      <main className="shell">
        <div className="topbar">
          <div className="brand">
            <h1>Stoki</h1>
            <span>rules-bound stokvels on Solana</span>
          </div>
          <span className="badge muted">loading…</span>
        </div>
      </main>
    );
  }

  return <Console />;
}
