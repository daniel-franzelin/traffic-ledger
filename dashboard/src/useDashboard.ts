import { useEffect, useState } from "react";
import { LEDGER, NODES } from "./config";
import { EMPTY_LEDGER, LedgerSync, type LedgerSnapshot } from "./ledger";
import { NetworkMonitor, type NetworkSnapshot } from "./network";

const EMPTY_NETWORK: NetworkSnapshot = {
  nodes: NODES.map((config) => ({ config, state: "connecting", since: Date.now() })),
  head: null,
  lastAdvanceAt: null,
  validators: null,
  consistency: null,
};

/** Starts the network monitor and the ledger sync once, and exposes their latest snapshots. */
export function useDashboard() {
  const [network, setNetwork] = useState<NetworkSnapshot>(EMPTY_NETWORK);
  const [ledger, setLedger] = useState<LedgerSnapshot>(EMPTY_LEDGER);

  useEffect(() => {
    const monitor = new NetworkMonitor(LEDGER, setNetwork);
    const sync = LEDGER ? new LedgerSync(LEDGER, (current) => monitor.candidates(current), setLedger) : null;
    monitor.start();
    sync?.start();
    return () => {
      monitor.stop();
      sync?.stop();
    };
  }, []);

  return { network, ledger };
}

/** Re-renders every `ms` so durations like "stalled for 12 s" keep counting. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
