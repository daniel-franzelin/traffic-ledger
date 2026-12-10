// Watches every node independently: one polling loop per node, so a dead node only
// affects its own card. A second loop derives network-wide facts (validators, stall,
// consistency between nodes).
import { keccak256, type Address, type Hex } from "viem";
import { NODES, POLL_MS, SLOW_AFTER_MS, STALL_AFTER_MS, SYNC_LAG_BLOCKS, type NodeConfig } from "./config";
import { ABI, lower } from "./decode";
import { client, errorMessage, rpc } from "./rpc";

export type NodeState = "connecting" | "online" | "offline";

export type NodeStatus = {
  config: NodeConfig;
  state: NodeState;
  /** ms timestamp of the last online/offline transition */
  since: number;
  head?: bigint;
  peers?: number;
  hash?: Hex;
  lastSeen?: number;
  error?: string;
  /** Validator address derived from the node's public key (admin_nodeInfo). */
  validator?: Address;
  /**
   * QBFT validator votes this node has queued (qbft_getPendingVotes): address -> true (add) /
   * false (remove). They are cast in blocks this node proposes.
   */
  pendingVotes?: Record<string, boolean>;
};

export type ValidatorVote = { address: Address; add: boolean; nodes: string[] };

/** Queued validator votes across all online nodes, grouped by candidate. */
export function pendingValidatorVotes(n: NetworkSnapshot): ValidatorVote[] {
  const byKey = new Map<string, ValidatorVote>();
  for (const node of n.nodes) {
    if (node.state !== "online") continue;
    for (const [addr, add] of Object.entries(node.pendingVotes ?? {})) {
      const key = `${lower(addr)}:${add}`;
      const v = byKey.get(key) ?? { address: lower(addr) as Address, add, nodes: [] };
      v.nodes.push(node.config.id);
      byKey.set(key, v);
    }
  }
  return [...byKey.values()];
}

export type ConsistencyRow = { id: string; head: bigint; hash?: Hex; nextId?: bigint; error?: string };

export type Consistency = {
  checkedAt: number;
  /** block height compared on all in-sync nodes */
  height: bigint;
  agree: boolean;
  rows: ConsistencyRow[];
  /** online nodes left out because they are still catching up */
  lagging: { id: string; behind: bigint }[];
};

export type NetworkSnapshot = {
  nodes: NodeStatus[];
  /** highest block seen on any node */
  head: bigint | null;
  /** ms timestamp when the highest head last increased */
  lastAdvanceAt: number | null;
  validators: Address[] | null;
  consistency: Consistency | null;
};

/** Byzantine quorum used by QBFT: ceil(2n/3) of n validators must sign a block. */
export const quorum = (validators: number) => Math.ceil((2 * validators) / 3);

export type ChainHealth = {
  level: "advancing" | "waiting" | "stalled" | "unreachable";
  /** ms since the best head last moved */
  sinceBlock: number | null;
  validators: number | null;
  quorum: number | null;
  /** validators whose node the dashboard can reach */
  reachable: number | null;
  quorumLost: boolean;
};

export function chainHealth(n: NetworkSnapshot, now: number): ChainHealth {
  const online = n.nodes.filter((x) => x.state === "online");
  const v = n.validators;
  const q = v ? quorum(v.length) : null;
  const reachable = v ? online.filter((x) => x.validator && v.includes(x.validator)).length : null;
  const quorumLost = q !== null && reachable !== null && reachable < q;
  const sinceBlock = n.lastAdvanceAt === null ? null : now - n.lastAdvanceAt;
  let level: ChainHealth["level"] = "advancing";
  if (online.length === 0) level = "unreachable";
  else if (sinceBlock !== null && (sinceBlock > STALL_AFTER_MS || (quorumLost && sinceBlock > SLOW_AFTER_MS))) level = "stalled";
  else if (sinceBlock !== null && sinceBlock > SLOW_AFTER_MS) level = "waiting";
  return { level, sinceBlock, validators: v?.length ?? null, quorum: q, reachable, quorumLost };
}

export class NetworkMonitor {
  private nodes: NodeStatus[];
  private head: bigint | null = null;
  private lastAdvanceAt: number | null = null;
  private validators: Address[] | null = null;
  private consistency: Consistency | null = null;
  private timers = new Set<number>();
  private stopped = false;

  constructor(
    private ledger: Address | null,
    private onChange: (s: NetworkSnapshot) => void,
    configs: NodeConfig[] = NODES,
  ) {
    const now = Date.now();
    this.nodes = configs.map((config) => ({ config, state: "connecting", since: now }));
  }

  start() {
    this.nodes.forEach((_, i) => this.loop(() => this.pollNode(i)));
    this.loop(() => this.pollNetwork());
  }

  stop() {
    this.stopped = true;
    this.timers.forEach((t) => clearTimeout(t));
  }

  /**
   * Nodes to read the ledger from: online ones first, highest head first, then config order.
   * The current source stays first while it is in sync, so the dashboard doesn't hop between nodes.
   */
  candidates(current?: string | null): NodeConfig[] {
    const head = (n: NodeStatus) => n.head ?? 0n;
    const online = this.nodes.filter((n) => n.state === "online").sort((a, b) => (head(b) > head(a) ? 1 : head(b) < head(a) ? -1 : 0));
    const keep = online.find((n) => n.config.id === current);
    if (keep && online.length > 0 && head(online[0]) - head(keep) <= SYNC_LAG_BLOCKS) online.unshift(...online.splice(online.indexOf(keep), 1));
    const connecting = this.nodes.filter((n) => n.state === "connecting");
    const rest = online.length + connecting.length > 0 ? [] : this.nodes;
    return [...online, ...connecting, ...rest].map((n) => n.config);
  }

  private loop(task: () => Promise<void>) {
    const run = async () => {
      if (this.stopped) return;
      try {
        await task();
      } catch {
        /* every task handles its own errors; never let the loop die */
      }
      if (this.stopped) return;
      this.emit();
      const t = window.setTimeout(() => {
        this.timers.delete(t);
        run();
      }, POLL_MS);
      this.timers.add(t);
    };
    run();
  }

  private emit() {
    this.onChange({
      nodes: this.nodes.map((n) => ({ ...n })),
      head: this.head,
      lastAdvanceAt: this.lastAdvanceAt,
      validators: this.validators,
      consistency: this.consistency,
    });
  }

  private async pollNode(i: number) {
    const prev = this.nodes[i];
    const c = client(prev.config.url);
    const now = Date.now();
    try {
      const block = await c.getBlock({ blockTag: "latest" });
      const [peers, validator, pendingVotes] = await Promise.all([
        rpc<Hex>(c, "net_peerCount").then(Number).catch(() => prev.peers),
        prev.validator ?? nodeValidator(c).catch(() => undefined),
        rpc<Record<string, boolean>>(c, "qbft_getPendingVotes").catch(() => prev.pendingVotes),
      ]);
      this.nodes[i] = {
        ...prev,
        state: "online",
        since: prev.state === "online" ? prev.since : now,
        head: block.number ?? prev.head,
        hash: block.hash ?? undefined,
        peers,
        validator,
        pendingVotes,
        lastSeen: now,
        error: undefined,
      };
      const head = block.number;
      if (head !== null && (this.head === null || head > this.head)) {
        this.head = head;
        this.lastAdvanceAt = now;
      }
    } catch (e) {
      this.nodes[i] = { ...prev, state: "offline", since: prev.state === "offline" ? prev.since : now, error: errorMessage(e) };
    }
  }

  private async pollNetwork() {
    const online = this.nodes.filter((n) => n.state === "online" && n.head !== undefined);
    if (online.length === 0) {
      this.consistency = null;
      return;
    }
    const best = online.reduce((a, b) => (b.head! > a.head! ? b : a));
    // QBFT validator set as seen by the best node, falling back to any other online node.
    for (const n of [best, ...online.filter((o) => o !== best)]) {
      try {
        const v = await rpc<Address[]>(client(n.config.url), "qbft_getValidatorsByBlockNumber", ["latest"]);
        this.validators = v.map(lower) as Address[];
        break;
      } catch {
        /* try the next node */
      }
    }
    this.consistency = await this.checkConsistency(online, best.head!);
  }

  /**
   * Replication check: on every in-sync node, read the block hash and nextId() at the same
   * height. Comparing at a common height (not "latest") avoids false alarms while a block is
   * still propagating.
   */
  private async checkConsistency(online: NodeStatus[], bestHead: bigint): Promise<Consistency> {
    const inSync = online.filter((n) => bestHead - n.head! <= SYNC_LAG_BLOCKS);
    const lagging = online.filter((n) => !inSync.includes(n)).map((n) => ({ id: n.config.id, behind: bestHead - n.head! }));
    const height = inSync.reduce((m, n) => (n.head! < m ? n.head! : m), bestHead);
    const rows = await Promise.all(
      inSync.map(async (n): Promise<ConsistencyRow> => {
        const c = client(n.config.url);
        try {
          const [block, nextId] = await Promise.all([
            c.getBlock({ blockNumber: height }),
            this.ledger
              ? (c.readContract({ address: this.ledger, abi: ABI, functionName: "nextId", blockNumber: height }) as Promise<bigint>)
              : Promise.resolve(undefined),
          ]);
          return { id: n.config.id, head: n.head!, hash: block.hash ?? undefined, nextId };
        } catch (e) {
          return { id: n.config.id, head: n.head!, error: errorMessage(e) };
        }
      }),
    );
    const ok = rows.filter((r) => !r.error);
    const agree =
      ok.length > 0 && ok.every((r) => r.hash === ok[0].hash && r.nextId === ok[0].nextId);
    return { checkedAt: Date.now(), height, agree, rows, lagging };
  }
}

/** The QBFT validator address of a node is the address of its node key (enode public key). */
async function nodeValidator(c: ReturnType<typeof client>): Promise<Address> {
  const info = await rpc<{ enode?: string; id?: string }>(c, "admin_nodeInfo");
  const pub = info.enode?.match(/^enode:\/\/([0-9a-fA-F]{128})@/)?.[1] ?? info.id;
  if (!pub || pub.length !== 128) throw new Error("no node key");
  // Ethereum address = last 20 bytes of keccak256(uncompressed public key without the 0x04 prefix)
  return `0x${keccak256(`0x${pub}`).slice(-40)}` as Address;
}
