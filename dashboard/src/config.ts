// Everything the dashboard needs to know about the network lives here.
// Adding a 5th–7th node or a new member state means editing these lists only.
import { isAddress, type Address } from "viem";

export type NodeConfig = {
  id: string;
  url: string;
  /** Who operates the node, shown on its card. */
  operator: string;
  /** Country code of the operating state, if it is a member state. */
  state?: string;
};

export const NODES: NodeConfig[] = [
  { id: "node1", url: "http://localhost:8545", operator: "Admin / deployer" },
  { id: "node2", url: "http://localhost:8546", operator: "Italy", state: "IT" },
  { id: "node3", url: "http://localhost:8547", operator: "Germany", state: "DE" },
  { id: "node4", url: "http://localhost:8548", operator: "Spain", state: "ES" },
];

/** Flag drawn with CSS stripes (emoji flags don't render on Windows). */
export type Flag = { direction: "vertical" | "horizontal"; colors: string[]; weights?: number[] };

export type StateConfig = {
  code: string;
  name: string;
  /** Known member address. Membership itself is read from the chain, this only seeds lookups. */
  address?: Address;
  flag?: Flag;
};

export const STATES: StateConfig[] = [
  {
    code: "IT",
    name: "Italy",
    address: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
    flag: { direction: "vertical", colors: ["#009246", "#ffffff", "#ce2b37"] },
  },
  {
    code: "DE",
    name: "Germany",
    address: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
    flag: { direction: "horizontal", colors: ["#000000", "#dd0000", "#ffce00"] },
  },
  {
    code: "ES",
    name: "Spain",
    address: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
    flag: { direction: "horizontal", colors: ["#aa151b", "#f1bf00", "#aa151b"], weights: [1, 2, 1] },
  },
];

/** Labels for accounts that are not member states (lowercase address -> label). */
export const ACCOUNT_LABELS: Record<string, string> = {
  "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266": "Admin",
};

const rawLedger = (import.meta.env?.VITE_LEDGER ?? "").trim();
/** Contract address from dashboard/.env (VITE_LEDGER). Null if missing or malformed. */
export const LEDGER: Address | null = isAddress(rawLedger) ? (rawLedger as Address) : null;
export const LEDGER_RAW = rawLedger;

export const POLL_MS = 1000;
/** Timeout for every live RPC call. */
export const RPC_TIMEOUT_MS = 1500;
/** Timeout for the bulk requests used while reconstructing history (batches of many blocks). */
export const HISTORY_TIMEOUT_MS = 8000;
/** Blocks per step while reconstructing history. */
export const HISTORY_CHUNK = 200n;
/** Block time from the genesis (blockperiodseconds). */
export const BLOCK_PERIOD_S = 2;
/** QBFT round timeout from the genesis (requesttimeoutseconds); it doubles with every round change. */
export const ROUND_TIMEOUT_S = 4;
/** No new block for this long: "waiting" (one round change with an offline proposer costs ~4 s). */
export const SLOW_AFTER_MS = 5000;
/** No new block for this long (or quorum lost and SLOW_AFTER_MS passed): "stalled". */
export const STALL_AFTER_MS = 12000;
/** A node more than this many blocks behind the best head counts as syncing. */
export const SYNC_LAG_BLOCKS = 3n;
/** Entries kept visible in the activity feed. */
export const FEED_LIMIT = 150;

export const stateByCode = (code: string | null | undefined) => STATES.find((s) => s.code === code);
