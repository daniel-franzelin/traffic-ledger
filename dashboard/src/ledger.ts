// Follows the ledger contract: reconstructs the full history on start, then processes every
// new block. Each block range is fetched completely before anything is committed, so a node
// failing halfway just means the same range is retried (possibly on another node).
import { toHex, type Address, type Block, type Hex, type Log, type PublicClient, type Transaction } from "viem";
import { ACCOUNT_LABELS, HISTORY_CHUNK, POLL_MS, STATES, type NodeConfig } from "./config";
import { ABI, caseFromTuple, country, decodeCall, decodeLog, lower, revertReason, shortHex, type CaseData } from "./decode";
import { client, errorMessage, maxBig, minBig, range, rpc } from "./rpc";

export type Actor = { address: Address; country: string | null; label: string };

export type FeedEntry = {
  key: string;
  /** event: an emitted event · rejected: a reverted transaction · call: a successful tx without events */
  kind: "event" | "rejected" | "call";
  name: string;
  args: Record<string, unknown>;
  /** bytes2 arguments decoded to country codes (e.g. licenceState -> "ES") */
  countries: Record<string, string | null>;
  caseId?: bigint;
  actor: Actor;
  block: bigint;
  time: number; // unix seconds (block timestamp)
  txHash: Hex;
  reason?: string;
  reasonNote?: string;
  /** true if it arrived while the dashboard was running (for the entry animation) */
  live: boolean;
};

export type CaseView = CaseData & {
  id: bigint;
  /** block timestamp of the last event touching this case */
  updatedAt: number | null;
  /** ms timestamp of the last live status change, for the row highlight */
  flashAt?: number;
  previousStatus?: number;
};

export type LedgerPhase = "connecting" | "no-contract" | "loading" | "live";

export type LedgerSnapshot = {
  phase: LedgerPhase;
  source: string | null;
  error: string | null;
  progress: number; // 0..1 while loading history
  lastBlock: bigint | null;
  cases: CaseView[]; // newest first
  feed: FeedEntry[]; // chronological
  members: { address: Address; country: string }[];
};

export const EMPTY_LEDGER: LedgerSnapshot = {
  phase: "connecting",
  source: null,
  error: null,
  progress: 0,
  lastBlock: null,
  cases: [],
  feed: [],
  members: [],
};

class NoContract extends Error {}

const LOG_WINDOW = 5000n; // Besu's default max block range for eth_getLogs
const MEMBER_ADD = /regist|admit|join|added|approved/i;
const MEMBER_REMOVE = /remov|expel|revok|left|leave/i;

export class LedgerSync {
  private stopped = false;
  private timer?: number;
  private initialized = false;
  private snapshotBlock = 0n; // block at which all cases were read initially
  private historyFrom = 0n;
  private historyTo = 0n;
  private lastProcessed = -1n;
  private phase: LedgerPhase = "connecting";
  private source: string | null = null;
  private error: string | null = null;
  private cases = new Map<bigint, CaseView>();
  private feed: FeedEntry[] = [];
  private members = new Map<string, string>(); // lowercase address -> country
  private countryCache = new Map<string, string | null>(); // countryOf() results for unknown senders
  // Snapshot arrays are rebuilt only when their content changed, so React can skip unchanged panels.
  private casesDirty = true;
  private feedDirty = true;
  private snapshot: LedgerSnapshot = EMPTY_LEDGER;
  private lastEmit = 0;

  constructor(
    private ledger: Address,
    private candidates: (current: string | null) => NodeConfig[],
    private onChange: (s: LedgerSnapshot) => void,
  ) {}

  start() {
    this.schedule(0);
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private schedule(ms: number) {
    if (!this.stopped) this.timer = window.setTimeout(() => this.run(), ms);
  }

  private async run() {
    let behind = false;
    let lastError: unknown = null;
    for (const node of this.candidates(this.source)) {
      try {
        behind = await this.step(node);
        this.source = node.id;
        lastError = null;
        break;
      } catch (e) {
        lastError = e;
        if (e instanceof NoContract) break;
      }
      if (this.stopped) return;
    }
    if (this.stopped) return;
    const phaseBefore = this.phase;
    if (lastError instanceof NoContract) {
      this.phase = "no-contract";
      this.error = null;
    } else if (lastError) {
      this.source = null;
      this.error = errorMessage(lastError);
    } else {
      this.error = null;
    }
    // While reconstructing history, render at most ~4 times per second.
    if (this.phase !== "loading" || phaseBefore !== "loading" || Date.now() - this.lastEmit > 250) this.emit();
    this.schedule(behind ? 0 : POLL_MS);
  }

  private emit() {
    const total = this.historyTo - this.historyFrom + 1n;
    const done = this.lastProcessed - this.historyFrom + 1n;
    const prev = this.snapshot;
    const members = [...this.members].map(([address, c]) => ({ address: address as Address, country: c }));
    this.snapshot = {
      phase: this.phase,
      source: this.source,
      error: this.error,
      progress: total > 0n ? Math.min(1, Math.max(0, Number(done) / Number(total))) : 1,
      lastBlock: this.lastProcessed >= 0n ? this.lastProcessed : null,
      cases: this.casesDirty ? [...this.cases.values()].sort((a, b) => (b.id > a.id ? 1 : -1)) : prev.cases,
      feed: this.feedDirty ? this.feed.slice() : prev.feed,
      members: JSON.stringify(members) === JSON.stringify(prev.members) ? prev.members : members,
    };
    this.casesDirty = this.feedDirty = false;
    this.lastEmit = Date.now();
    this.onChange(this.snapshot);
  }

  /** One unit of work on one node. Returns true if there is more to do right away. */
  private async step(node: NodeConfig): Promise<boolean> {
    const live = client(node.url);
    const bulk = client(node.url, "bulk");
    const head = await live.getBlockNumber();

    if (!this.initialized) {
      await this.init(live, bulk, head);
      return true;
    }
    if (head <= this.lastProcessed) {
      if (this.phase === "loading") this.phase = "live";
      return false;
    }
    const from = this.lastProcessed + 1n;
    const to = minBig(head, from + HISTORY_CHUNK - 1n);
    await this.processRange(to - from < 4n ? live : bulk, from, to);
    if (this.lastProcessed >= this.historyTo) this.phase = "live";
    return to < head;
  }

  /** Read all cases at the current head and find where the contract's history starts. */
  private async init(live: PublicClient, bulk: PublicClient, head: bigint) {
    const code = await live.getCode({ address: this.ledger, blockNumber: head });
    if (!code || code === "0x") throw new NoContract();

    const nextId = (await live.readContract({ address: this.ledger, abi: ABI, functionName: "nextId", blockNumber: head })) as bigint;
    const cases = await Promise.all(range(0n, nextId).map((id) => this.readCase(bulk, id, head)));

    // Membership as currently stored on-chain, for the configured addresses.
    const known = STATES.filter((s) => s.address);
    const codes = await Promise.all(known.map((s) => this.countryOf(bulk, s.address!, head)));

    // The first ledger log marks where history starts (the contract emits on every successful change).
    let first: bigint | null = null;
    for (let a = 0n; a <= head && first === null; a += LOG_WINDOW) {
      const logs = await bulk.getLogs({ address: this.ledger, fromBlock: a, toBlock: minBig(head, a + LOG_WINDOW - 1n) });
      if (logs.length > 0) first = logs[0].blockNumber;
    }

    // Commit only after everything above succeeded.
    for (const c of cases) this.cases.set(c.id, c);
    this.casesDirty = true;
    known.forEach((s, i) => {
      if (codes[i]) this.members.set(lower(s.address!), codes[i]!);
    });
    this.snapshotBlock = head;
    this.historyFrom = first ?? maxBig(0n, head - 500n);
    this.historyTo = head;
    this.lastProcessed = this.historyFrom - 1n;
    this.phase = "loading";
    this.initialized = true;
  }

  private async readCase(c: PublicClient, id: bigint, blockNumber: bigint): Promise<CaseView> {
    const t = (await c.readContract({ address: this.ledger, abi: ABI, functionName: "cases", args: [id], blockNumber })) as readonly unknown[];
    return { id, ...caseFromTuple(t), updatedAt: this.cases.get(id)?.updatedAt ?? null };
  }

  private async countryOf(c: PublicClient, address: Address, blockNumber?: bigint): Promise<string | null> {
    try {
      const v = await c.readContract({ address: this.ledger, abi: ABI, functionName: "countryOf", args: [address], blockNumber });
      return country(v);
    } catch {
      return null;
    }
  }

  /** Fetch everything for blocks [from, to], then commit in one go. */
  private async processRange(c: PublicClient, from: bigint, to: bigint) {
    const isLive = this.phase === "live";
    const [logs, blocks] = await Promise.all([
      c.getLogs({ address: this.ledger, fromBlock: from, toBlock: to }),
      Promise.all(range(from, to + 1n).map((n) => c.getBlock({ blockNumber: n, includeTransactions: true }))),
    ]);

    const times = new Map<bigint, number>();
    const txs = new Map<Hex, Transaction>();
    for (const b of blocks as Block<bigint, true>[]) {
      times.set(b.number!, Number(b.timestamp));
      for (const tx of b.transactions) txs.set(tx.hash, tx);
    }

    // Ledger transactions that emitted nothing: reverted (rejected action) or silent success.
    const withLogs = new Set(logs.map((l) => l.transactionHash));
    const silent = [...txs.values()].filter((tx) => tx.to && lower(tx.to) === lower(this.ledger) && !withLogs.has(tx.hash));
    const receipts = await Promise.all(silent.map((tx) => c.getTransactionReceipt({ hash: tx.hash })));
    const reasons = await Promise.all(
      silent.map((tx, i) => (receipts[i].status === "reverted" ? this.replayReason(c, tx) : Promise.resolve({}))),
    );

    // Resolve senders that are neither known members nor labelled accounts.
    const senders = new Set([...logs.map((l) => txs.get(l.transactionHash!)?.from), ...silent.map((t) => t.from)].filter(Boolean).map((a) => lower(a!)));
    const unknown = [...senders].filter((a) => !this.members.has(a) && !this.countryCache.has(a) && !ACCOUNT_LABELS[a]);
    const resolved = await Promise.all(unknown.map((a) => this.countryOf(c, a as Address)));

    // Build entries in chain order.
    type Pending = { order: [bigint, number, number]; entry: Omit<FeedEntry, "actor">; from?: Address };
    const pending: Pending[] = [];
    for (const l of logs as Log<bigint, number, false>[]) {
      const d = decodeLog(l);
      const tx = txs.get(l.transactionHash!);
      pending.push({
        order: [l.blockNumber!, l.transactionIndex ?? 0, l.logIndex ?? 0],
        from: tx?.from,
        entry: this.entry("event", d.name, d.args, l.blockNumber!, times.get(l.blockNumber!) ?? 0, l.transactionHash!, isLive, `${l.transactionHash}:${l.logIndex}`),
      });
    }
    silent.forEach((tx, i) => {
      const d = decodeCall(tx.input);
      const rejected = receipts[i].status === "reverted";
      const e = this.entry(rejected ? "rejected" : "call", d.name, d.args, tx.blockNumber!, times.get(tx.blockNumber!) ?? 0, tx.hash, isLive, tx.hash);
      pending.push({ order: [tx.blockNumber!, tx.transactionIndex ?? 0, -1], from: tx.from, entry: { ...e, ...reasons[i] } });
    });
    pending.sort((a, b) => cmp(a.order[0], b.order[0]) || a.order[1] - b.order[1] || a.order[2] - b.order[2]);

    // Live blocks: re-read the cases they touched, plus any new ids.
    let fresh: CaseView[] = [];
    if (to > this.snapshotBlock) {
      const touched = new Set<bigint>();
      for (const p of pending) if (p.entry.kind === "event" && p.entry.caseId !== undefined && p.entry.block > this.snapshotBlock) touched.add(p.entry.caseId);
      const nextId = (await c.readContract({ address: this.ledger, abi: ABI, functionName: "nextId", blockNumber: to })) as bigint;
      for (let id = BigInt(this.cases.size); id < nextId; id++) touched.add(id);
      fresh = await Promise.all([...touched].filter((id) => id < nextId).map((id) => this.readCase(c, id, to)));
    }

    // ---- commit ----
    if (pending.length > 0) this.feedDirty = this.casesDirty = true;
    if (fresh.length > 0) this.casesDirty = true;
    unknown.forEach((a, i) => this.countryCache.set(a, resolved[i]));
    for (const p of pending) {
      const entry: FeedEntry = { ...p.entry, actor: this.actor(p.from) };
      this.feed.push(entry);
      this.applyMembership(entry);
      if (entry.caseId !== undefined && entry.kind === "event") {
        const cs = this.cases.get(entry.caseId);
        if (cs) this.cases.set(entry.caseId, { ...cs, updatedAt: entry.time });
      }
    }
    const now = Date.now();
    for (const f of fresh) {
      const old = this.cases.get(f.id);
      const updatedAt = this.cases.get(f.id)?.updatedAt ?? null;
      const changed = !old || old.status !== f.status;
      this.cases.set(f.id, {
        ...f,
        updatedAt,
        flashAt: changed ? now : old?.flashAt,
        previousStatus: changed ? old?.status : old?.previousStatus,
      });
    }
    this.lastProcessed = to;
  }

  private entry(kind: FeedEntry["kind"], name: string, args: Record<string, unknown>, block: bigint, time: number, txHash: Hex, live: boolean, key: string): Omit<FeedEntry, "actor"> {
    const countries: Record<string, string | null> = {};
    for (const [k, v] of Object.entries(args)) if (typeof v === "string" && /^0x[0-9a-fA-F]{4}$/.test(v)) countries[k] = country(v);
    const id = args.id ?? args.caseId;
    return { key, kind, name, args, countries, caseId: typeof id === "bigint" ? id : undefined, block, time, txHash, live };
  }

  /**
   * Replays a reverted transaction to get its revert reason: first on the state of the block
   * before (exact), and if the node has pruned that state, on the current state.
   */
  private async replayReason(c: PublicClient, tx: Transaction): Promise<{ reason?: string; reasonNote?: string }> {
    const call = { from: tx.from, to: tx.to, data: tx.input, gas: toHex(tx.gas) };
    const before = tx.blockNumber! > 0n ? toHex(tx.blockNumber! - 1n) : "earliest";
    for (const [tag, note] of [[before, undefined], ["latest", "replayed on current state"]] as const) {
      try {
        await rpc(c, "eth_call", [call, tag]);
        return {}; // does not revert when replayed: reason unknown
      } catch (e) {
        const reason = revertReason(e);
        if (reason) return { reason, reasonNote: note };
        // not a revert (e.g. pruned historical state): try the next option
      }
    }
    return {};
  }

  private actor(from?: Address): Actor {
    if (!from) return { address: "0x0000000000000000000000000000000000000000", country: null, label: "unknown" };
    const a = lower(from);
    const c = this.members.get(a) ?? this.countryCache.get(a) ?? STATES.find((s) => s.address && lower(s.address) === a)?.code ?? null;
    return { address: from, country: c, label: c ?? ACCOUNT_LABELS[a] ?? shortHex(from) };
  }

  /** Membership is derived from events: StateRegistered, and any future add/remove-member event. */
  private applyMembership(e: FeedEntry) {
    if (e.kind !== "event") return;
    const addr = Object.values(e.args).find((v): v is Address => typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v));
    if (!addr) return;
    const code = Object.values(e.countries).find(Boolean) ?? null;
    if (MEMBER_REMOVE.test(e.name)) this.members.delete(lower(addr));
    else if (MEMBER_ADD.test(e.name) && code) this.members.set(lower(addr), code);
    this.countryCache.delete(lower(addr));
  }
}

const cmp = (a: bigint, b: bigint) => (a < b ? -1 : a > b ? 1 : 0);
