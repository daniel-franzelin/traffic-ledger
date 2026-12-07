// Simplified national penalty policies, copied from authority/authority.ts.
// Facts are on-chain; consequences are computed here, per licence state.
import type { FeedEntry } from "./ledger";

export type Consequence = { points: number; ban?: string; note: string };

export const POLICY: Record<string, (category: number) => Consequence> = {
  DE: (c) => ({ points: c >= 3 ? 2 : 1, ban: c >= 3 ? "1 month driving ban" : undefined, note: c >= 3 ? "+ 1 month driving ban" : "" }),
  ES: (c) => ({ points: [0, 2, 4, 6][c] ?? 6, note: "deducted from 12-point licence" }),
  IT: (c) => ({ points: [0, 3, 5, 10][c] ?? 10, note: "deducted from 20-point licence" }),
};

/** One-line description of each national system, shown under the state's total. */
export const POLICY_SUMMARY: Record<string, string> = {
  DE: "cat. ≥ 3: 2 points + 1 month ban · otherwise 1 point",
  ES: "cat. 1/2/3: 2/4/6 points off a 12-point licence",
  IT: "cat. 1/2/3: 3/5/10 points off a 20-point licence",
};

export type PenaltyLine = {
  key: string;
  caseId: bigint;
  kind: "applied" | "reversed";
  points: number;
  category: number;
  note: string;
  ban?: string;
  time: number;
};

export type StatePenalties = {
  activePoints: number;
  activeBans: number;
  applied: number;
  reversed: number;
  lines: PenaltyLine[]; // chronological
  hasPolicy: boolean;
};

/**
 * Replays the event history: points are applied to the licence state on NominationAccepted /
 * KeeperIsDriver and reversed on ContestResolved(upheld = true), exactly like authority.ts.
 */
export function computePenalties(feed: FeedEntry[], fallbackCategory: (id: bigint) => number | undefined): Map<string, StatePenalties> {
  const result = new Map<string, StatePenalties>();
  const categoryOf = new Map<bigint, number>();
  const active = new Map<bigint, { state: string; c: Consequence; category: number }>();
  const forState = (s: string) => {
    let p = result.get(s);
    if (!p) result.set(s, (p = { activePoints: 0, activeBans: 0, applied: 0, reversed: 0, lines: [], hasPolicy: s in POLICY }));
    return p;
  };

  for (const e of feed) {
    if (e.kind !== "event" || e.caseId === undefined) continue;
    const id = e.caseId;
    switch (e.name) {
      case "CaseCreated":
        categoryOf.set(id, Number(e.args.category));
        break;
      case "NominationAccepted":
      case "KeeperIsDriver": {
        const state = e.countries.licenceState;
        if (!state) break;
        const p = forState(state);
        const policy = POLICY[state];
        if (!policy) break;
        const category = categoryOf.get(id) ?? fallbackCategory(id) ?? 0;
        const c = policy(category);
        active.set(id, { state, c, category });
        p.activePoints += c.points;
        if (c.ban) p.activeBans += 1;
        p.applied += 1;
        p.lines.push({ key: `${e.key}:a`, caseId: id, kind: "applied", points: c.points, category, note: c.note, ban: c.ban, time: e.time });
        break;
      }
      case "ContestResolved": {
        const a = active.get(id);
        if (!e.args.upheld || !a) break;
        const p = forState(a.state);
        p.activePoints -= a.c.points;
        if (a.c.ban) p.activeBans -= 1;
        p.reversed += 1;
        p.lines.push({ key: `${e.key}:r`, caseId: id, kind: "reversed", points: a.c.points, category: a.category, note: "appeal upheld abroad", time: e.time });
        active.delete(id);
        break;
      }
    }
  }
  return result;
}
