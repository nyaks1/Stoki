"use client";

import dynamic from "next/dynamic";
import "@pollar/react/styles.css";
import { POLLAR_KEY } from "../lib/config";

// Pollar keeps its client and session in browser storage, so it is mounted only
// on the client. Server rendering would build a client with no browser APIs.
const PollarProvider = dynamic(
  () => import("@pollar/react").then((module) => module.PollarProvider),
  { ssr: false }
);

export function Providers({ children }: { children: React.ReactNode }) {
  return <PollarProvider client={{ apiKey: POLLAR_KEY }}>{children}</PollarProvider>;
}
