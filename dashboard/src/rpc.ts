// Thin wrapper around viem clients: one client per node URL, short timeouts, no retries,
// so an offline node fails fast and never blocks the others.
import { createPublicClient, http, BaseError, type PublicClient } from "viem";
import { HISTORY_TIMEOUT_MS, RPC_TIMEOUT_MS } from "./config";

export type Kind = "live" | "bulk";
const clients = new Map<string, PublicClient>();

/**
 * live: 1.5 s timeout, one HTTP request per call.
 * bulk: longer timeout and JSON-RPC batching, for history reconstruction.
 */
export function client(url: string, kind: Kind = "live"): PublicClient {
  const key = `${kind}:${url}`;
  let c = clients.get(key);
  if (!c) {
    c = createPublicClient({
      cacheTime: 0, // never serve a cached block number
      transport: http(url, {
        timeout: kind === "live" ? RPC_TIMEOUT_MS : HISTORY_TIMEOUT_MS,
        retryCount: 0,
        batch: kind === "bulk" ? { batchSize: 50, wait: 0 } : false,
      }),
    });
    clients.set(key, c);
  }
  return c;
}

/** Raw JSON-RPC call, for methods viem has no typed action for (net_peerCount, qbft_*, admin_*). */
export function rpc<T>(c: PublicClient, method: string, params: unknown[] = []): Promise<T> {
  return (c.request as (args: { method: string; params: unknown[] }) => Promise<T>)({ method, params });
}

/** Short human-readable error message. */
export function errorMessage(e: unknown): string {
  if (e instanceof BaseError) {
    if (e.name === "TimeoutError") return "timeout";
    if (e.name === "HttpRequestError") return "connection refused";
    return e.shortMessage;
  }
  return e instanceof Error ? e.message : String(e);
}

export function range(from: bigint, toExclusive: bigint): bigint[] {
  const out: bigint[] = [];
  for (let i = from; i < toExclusive; i++) out.push(i);
  return out;
}

export const minBig = (a: bigint, b: bigint) => (a < b ? a : b);
export const maxBig = (a: bigint, b: bigint) => (a > b ? a : b);
