import { memo } from "react";
import { STATUS_NAMES, statusName } from "../decode";
import { categoryLabel, clock } from "../format";
import type { CaseView } from "../ledger";
import { StateTag } from "./StateTag";
import { humanize, StatusBadge } from "./StatusBadge";

/**
 * The row highlight is a CSS animation: a row is keyed by its last status change (flashAt),
 * so it re-mounts and animates once when the status changes, without a timer.
 */
export const CasesPanel = memo(function CasesPanel({ cases, loading }: { cases: CaseView[]; loading: boolean }) {
  const counts = new Map<number, number>();
  for (const c of cases) counts.set(c.status, (counts.get(c.status) ?? 0) + 1);
  const statuses = [...new Set([...STATUS_NAMES.map((_, i) => i), ...counts.keys()])].filter((s) => counts.get(s));

  return (
    <section className="card panel cases" aria-label="Cases">
      <div className="panel__head">
        <h2>Cases <span className="count">{cases.length}</span></h2>
        <div className="status-summary">
          {statuses.map((s) => (
            <span key={s} className="status-summary__item" title={statusName(s)}>
              <StatusBadge status={s} /> <span className="mono">{counts.get(s)}</span>
            </span>
          ))}
        </div>
      </div>
      <div className="panel__body">
        {cases.length === 0 ? (
          <p className="empty">{loading ? "Loading cases…" : "No cases yet. Run script/demo.sh to create some."}</p>
        ) : (
          <table className="cases__table">
            <thead>
              <tr>
                <th>Case</th>
                <th title="offence state → registration state → licence state">Offence → Reg. → Licence</th>
                <th>Category</th>
                <th>Status</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {cases.map((c) => (
                <CaseRow key={`${c.id}-${c.flashAt ?? 0}`} c={c} />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
});

/** One row; memoised so a new block only re-renders the cases it changed. */
const CaseRow = memo(function CaseRow({ c }: { c: CaseView }) {
  const flashing = c.flashAt !== undefined;
  return (
    <tr className={flashing ? "flash" : undefined}>
      <td className="mono case-id">{c.id.toString()}</td>
      <td>
        <span className="route">
          <StateTag code={c.offenceState} title="offence state" />
          <span className="arrow" aria-hidden>→</span>
          <StateTag code={c.registrationState} title="registration state" />
          <span className="arrow" aria-hidden>→</span>
          <StateTag code={c.licenceState} title="licence state" />
        </span>
      </td>
      <td>
        <span className={`cat cat--${c.category}`}>
          {c.category} <span className="muted">{categoryLabel(c.category)}</span>
        </span>
      </td>
      <td>
        <StatusBadge status={c.status} />
        {flashing && c.previousStatus !== undefined && <span className="was muted">was {humanize(statusName(c.previousStatus))}</span>}
      </td>
      <td className="mono">{c.updatedAt ? clock(c.updatedAt) : "—"}</td>
    </tr>
  );
});
