import { LEDGER } from "../config";
import { shortHex } from "../decode";
import type { LedgerSnapshot } from "../ledger";

export function Header({ ledger, now, theme, onToggleTheme }: { ledger: LedgerSnapshot; now: number; theme: string; onToggleTheme: () => void }) {
  let sync: string;
  if (ledger.phase === "connecting") sync = ledger.error ? `No node reachable (${ledger.error})` : "Connecting…";
  else if (ledger.phase === "no-contract") sync = "No contract at this address";
  else if (ledger.phase === "loading") sync = `Loading history ${Math.round(ledger.progress * 100)} %`;
  else sync = ledger.error ? `Retrying (${ledger.error})` : "Live";

  return (
    <header className="header">
      <div>
        <h1>Traffic Ledger</h1>
        <p className="subtitle">Cross-border traffic offences on a permissioned blockchain · Hyperledger Besu · QBFT</p>
      </div>
      <dl className="header__meta">
        <div>
          <dt>Contract</dt>
          <dd className="mono">{LEDGER ? shortHex(LEDGER, 8, 6) : "—"}</dd>
        </div>
        <div>
          <dt>Reading via</dt>
          <dd>{ledger.source ?? "—"}</dd>
        </div>
        <div>
          <dt>Sync</dt>
          <dd className={`sync sync--${ledger.phase}${ledger.error ? " sync--error" : ""}`}>{sync}</dd>
        </div>
        <div>
          <dt>Time</dt>
          <dd className="mono">{new Date(now).toLocaleTimeString("en-GB")}</dd>
        </div>
      </dl>
      <button className="theme-toggle" onClick={onToggleTheme} aria-label="Toggle light or dark theme">
        {theme === "dark" ? "Light" : "Dark"} theme
      </button>
    </header>
  );
}
