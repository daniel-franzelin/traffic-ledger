// Everything the dashboard needs to know about the network lives here.
// Adding a 5th–7th node or a new member state means editing these lists only.
import { isAddress, type Address } from "viem";
import { COUNTRIES } from "./countries";

export type NodeConfig = {
  id: string;
  url: string;
  /** Who operates the node, shown on its card. */
  operator: string;
  /** Country code of the operating state, if it is a member state. */
  state?: string;
  /** Short remark under the operator, e.g. the node's role. */
  note?: string;
};

// The validator set is NOT configured here: it is read from qbft_getValidatorsByBlockNumber, so a
// node that is voted in as a QBFT validator shows up as one by itself.
export const NODES: NodeConfig[] = [
  { id: "node1", url: "http://localhost:8545", operator: "Deployer node", note: "no special rights" },
  { id: "node2", url: "http://localhost:8546", operator: "Italy", state: "IT" },
  { id: "node3", url: "http://localhost:8547", operator: "Germany", state: "DE" },
  { id: "node4", url: "http://localhost:8548", operator: "Spain", state: "ES" },
  // 5th node for France, once it exists (use the host port from network/docker-compose.yml):
  // { id: "node5", url: "http://localhost:8549", operator: "France", state: "FR" },
];

export type StateConfig = {
  code: string;
  /** Known member address. Membership itself is read from the chain; this only seeds lookups. */
  address?: Address;
};

/** Member states whose addresses are known in advance. Names and flags come from countries.ts. */
export const STATES: StateConfig[] = [
  { code: "IT", address: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8" },
  { code: "DE", address: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC" },
  { code: "ES", address: "0x90F79bf6EB2c4f870365E785982E1f101E93b906" },
  { code: "FR", address: "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65" },
];

/** Labels for accounts that are not member states (lowercase address -> label). */
export const ACCOUNT_LABELS: Record<string, string> = {
  "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266": "Deployer",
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

/** Display name of a country code ("FR" -> "France"); the code itself if unknown. */
export const countryName = (code: string) => COUNTRIES[code]?.name ?? code;
