// Everything that turns raw chain data into readable values. All names come from the ABI
// (and the generated status list), so new events, functions and statuses need no code change.
import {
  decodeAbiParameters,
  decodeErrorResult,
  decodeEventLog,
  decodeFunctionData,
  hexToString,
  type Abi,
  type AbiFunction,
  type Address,
  type Hex,
} from "viem";
import abiJson from "./generated/TrafficLedger.abi.json";
import statusJson from "./generated/statuses.json";

export const ABI = abiJson as Abi;
export const STATUS_NAMES = statusJson as string[];

export const statusName = (i: number) => STATUS_NAMES[i] ?? `Status ${i}`;

/** bytes2 country code (0x4954) -> "IT"; 0x0000 -> null. */
export function country(value: unknown): string | null {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]*$/.test(value) || /^0x0*$/.test(value)) return null;
  try {
    const s = hexToString(value as Hex, { size: 2 }).replace(/\0/g, "");
    return /^[\x20-\x7e]+$/.test(s) ? s : value;
  } catch {
    return value;
  }
}

export const shortHex = (h: string, head = 6, tail = 4) => (h.length <= head + tail + 2 ? h : `${h.slice(0, head)}…${h.slice(-tail)}`);

export type Decoded = { name: string; args: Record<string, unknown> };

/** Decode a contract log; logs that don't match the ABI become a generic entry instead of an error. */
export function decodeLog(log: { data: Hex; topics: readonly Hex[] }): Decoded {
  try {
    const d = decodeEventLog({ abi: ABI, data: log.data, topics: log.topics as [Hex, ...Hex[]], strict: false });
    const args = Array.isArray(d.args) ? Object.fromEntries(d.args.map((v, i) => [`arg${i}`, v])) : ((d.args ?? {}) as Record<string, unknown>);
    return { name: d.eventName ?? "UnknownEvent", args };
  } catch {
    return { name: "UnknownEvent", args: { topic: log.topics[0] ?? "0x" } };
  }
}

/** Decode a transaction's input into function name and named args. */
export function decodeCall(input: Hex): Decoded {
  try {
    const { functionName, args = [] } = decodeFunctionData({ abi: ABI, data: input });
    const item = ABI.find((x): x is AbiFunction => x.type === "function" && x.name === functionName && x.inputs.length === args.length);
    const named = Object.fromEntries(args.map((v, i) => [item?.inputs[i]?.name || `arg${i}`, v]));
    return { name: functionName, args: named };
  } catch {
    return { name: input.length >= 10 ? input.slice(0, 10) : "unknown function", args: {} };
  }
}

/** Format an argument value for generic display. */
export function formatArg(v: unknown): string {
  if (typeof v === "bigint") return v.toString();
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "string" && v.startsWith("0x")) {
    if (v.length === 6) return country(v) ?? "—";
    return shortHex(v);
  }
  return String(v);
}

/** Look at an RPC error and return the revert reason, or null if the error is not a revert. */
export function revertReason(e: unknown): string | null {
  const seen = new Set<unknown>();
  let cur: unknown = e;
  while (cur && typeof cur === "object" && !seen.has(cur)) {
    seen.add(cur);
    const o = cur as { data?: unknown; message?: unknown; details?: unknown; shortMessage?: unknown; cause?: unknown };
    const data = typeof o.data === "string" ? o.data : typeof (o.data as { data?: unknown })?.data === "string" ? (o.data as { data: string }).data : undefined;
    if (data?.startsWith("0x") && data.length >= 10) {
      try {
        if (data.startsWith("0x08c379a0")) return decodeAbiParameters([{ type: "string" }], `0x${data.slice(10)}`)[0];
        const err = decodeErrorResult({ abi: ABI, data: data as Hex });
        return err.errorName;
      } catch {
        /* fall through to message parsing */
      }
    }
    for (const m of [o.details, o.shortMessage, o.message]) {
      if (typeof m !== "string") continue;
      const hit = m.match(/reverted\s*\(([^)]*)\)/i) ?? m.match(/reverted(?: with reason string)?:\s*'?([^'\n]+)'?/i);
      if (hit) return hit[1].trim();
      if (/execution reverted/i.test(m)) return "reverted without reason";
    }
    cur = o.cause;
  }
  return null;
}

export type CaseData = {
  offenceState: string | null;
  registrationState: string | null;
  licenceState: string | null;
  category: number;
  offenceTime: number;
  deadline: number;
  status: number;
};

const casesFn = ABI.find((x): x is AbiFunction => x.type === "function" && x.name === "cases");
// Fallback order from DASHBOARD_GUIDE.md if the ABI outputs are unnamed.
const CASE_FIELDS = ["offenceState", "registrationState", "licenceState", "plateHash", "category", "offenceTime", "deadline", "nominationHash", "status"];

/** Map the `cases(id)` tuple to named fields, by the ABI's output names (so added fields don't break it). */
export function caseFromTuple(t: readonly unknown[]): CaseData {
  const names = casesFn?.outputs.map((o, i) => o.name || CASE_FIELDS[i]) ?? CASE_FIELDS;
  const f: Record<string, unknown> = {};
  names.forEach((n, i) => (f[n] = t[i]));
  return {
    offenceState: country(f.offenceState),
    registrationState: country(f.registrationState),
    licenceState: country(f.licenceState),
    category: Number(f.category ?? 0),
    offenceTime: Number(f.offenceTime ?? 0),
    deadline: Number(f.deadline ?? 0),
    status: Number(f.status ?? 0),
  };
}

export const lower = (a: Address | string) => a.toLowerCase();
