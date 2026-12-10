import { memo } from "react";
import { countryName, STATES } from "../config";
import { clock, plural } from "../format";
import { POLICY, POLICY_SUMMARY, type StatePenalties } from "../policy";
import { StateTag } from "./StateTag";

const LINES = 4;

export const PenaltiesPanel = memo(function PenaltiesPanel({ penalties }: { penalties: Map<string, StatePenalties> }) {
  const all = [...new Set([...STATES.map((s) => s.code), ...penalties.keys()])];
  // A card for every state with a national policy (or penalties); the rest are listed in one line.
  const codes = all.filter((c) => c in POLICY || (penalties.get(c)?.lines.length ?? 0) > 0);
  const without = all.filter((c) => !codes.includes(c));
  return (
    <section className="card panel penalties" aria-label="National consequences">
      <div className="panel__head">
        <h2>National consequences</h2>
        <span className="muted">applied by the licence state</span>
      </div>
      <div className="panel__body penalties__list">
        {codes.map((code) => {
          const p = penalties.get(code);
          const name = countryName(code);
          return (
            <article key={code} className="penalty">
              <div className="penalty__head">
                <StateTag code={code} size="lg" />
                <span className="penalty__name">{name}</span>
                <span className="penalty__total">
                  <span className="penalty__points mono">{p?.activePoints ?? 0}</span> points
                  {(p?.activeBans ?? 0) > 0 && <span className="penalty__ban"> + {plural(p!.activeBans, "ban")}</span>}
                </span>
              </div>
              <p className="penalty__policy muted">{POLICY_SUMMARY[code] ?? "no national policy configured"}</p>
              {p && p.lines.length > 0 ? (
                <ul className="penalty__lines">
                  {p.lines.slice(-LINES).reverse().map((l) => (
                    <li key={l.key} className={`penalty__line penalty__line--${l.kind}`}>
                      <span className="mono muted">{clock(l.time)}</span>
                      <span className="penalty__delta mono">
                        <span aria-hidden>{l.kind === "applied" ? "▲" : "▼"}</span> {l.kind === "applied" ? "+" : "−"}
                        {l.points}
                      </span>
                      <span>
                        case {l.caseId.toString()} · {l.kind === "applied" ? `cat. ${l.category}${l.ban ? ` + ${l.ban}` : ""}` : "appeal upheld, reversed"}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No penalties yet.</p>
              )}
              {p && (p.applied > LINES || p.reversed > 0) && (
                <p className="penalty__tally muted">
                  {plural(p.applied, "penalty", "penalties")} applied, {p.reversed} reversed
                </p>
              )}
            </article>
          );
        })}
        {without.length > 0 && (
          <p className="penalty__none muted">
            No national policy configured for{" "}
            {without.map((c, i) => (
              <span key={c}>
                {i > 0 && ", "}
                <StateTag code={c} />
              </span>
            ))}
          </p>
        )}
      </div>
    </section>
  );
});
