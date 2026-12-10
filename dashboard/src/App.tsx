import { useEffect, useMemo, useState } from "react";
import { LEDGER, LEDGER_RAW } from "./config";
import { computePenalties } from "./policy";
import { useDashboard, useNow } from "./useDashboard";
import { CasesPanel } from "./components/CasesPanel";
import { FeedPanel } from "./components/FeedPanel";
import { Header } from "./components/Header";
import { NetworkPanel } from "./components/NetworkPanel";
import { MembershipPanel } from "./components/MembershipPanel";
import { PenaltiesPanel } from "./components/PenaltiesPanel";

export default function App() {
  const { network, ledger } = useDashboard();
  const now = useNow(500);
  const [theme, setTheme] = useState(() => localStorage.getItem("theme") ?? "light");
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("theme", theme);
  }, [theme]);

  const penalties = useMemo(() => {
    const byId = new Map(ledger.cases.map((c) => [c.id, c.category]));
    return computePenalties(ledger.feed, (id) => byId.get(id));
  }, [ledger.feed, ledger.cases]);

  return (
    <div className="app">
      <Header ledger={ledger} now={now} theme={theme} onToggleTheme={() => setTheme(theme === "dark" ? "light" : "dark")} />
      {!LEDGER && (
        <div className="banner banner--bad" role="alert">
          {LEDGER_RAW ? `VITE_LEDGER "${LEDGER_RAW}" is not a valid address.` : "VITE_LEDGER is not set."} Put the contract address
          in <code>dashboard/.env</code> (<code>VITE_LEDGER=0x…</code>) and restart <code>npm run dev</code>.
        </div>
      )}
      {ledger.phase === "no-contract" && (
        <div className="banner banner--bad" role="alert">
          No contract found at <code>{LEDGER}</code>. Was it redeployed? Update <code>VITE_LEDGER</code> in <code>dashboard/.env</code>.
        </div>
      )}
      <NetworkPanel network={network} now={now} />
      <main className="main">
        <CasesPanel cases={ledger.cases} loading={ledger.phase === "connecting"} />
        <FeedPanel feed={ledger.feed} />
        <div className="side">
          <MembershipPanel membership={ledger.membership} loading={ledger.phase !== "live"} />
          <PenaltiesPanel penalties={penalties} />
        </div>
      </main>
    </div>
  );
}
