"use client";

import type { LogEntry } from "../lib/useStokvel";
import { EXPLORER } from "../lib/config";

export function Activity({ log, onClear }: { log: LogEntry[]; onClear: () => void }) {
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2>Activity</h2>
        {log.length > 0 && (
          <button className="ghost" onClick={onClear}>
            Clear
          </button>
        )}
      </div>
      <p className="sub">Every signature, and every refusal, straight from the program.</p>

      {log.length === 0 && (
        <div className="notice">
          Nothing yet. Create a stokvel, or load one you made earlier.
        </div>
      )}

      {log.map((entry) => (
        <div
          key={entry.id}
          className={`notice ${entry.kind === "error" ? "error" : entry.kind === "ok" ? "ok" : ""}`}
        >
          <div>{entry.text}</div>
          {entry.signature && (
            <a className="mono" href={EXPLORER(entry.signature)} target="_blank" rel="noreferrer">
              {entry.signature.slice(0, 24)}…
            </a>
          )}
        </div>
      ))}
    </div>
  );
}
