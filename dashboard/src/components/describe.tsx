import type { ReactNode } from "react";
import { formatArg } from "../decode";
import { categoryLabel, date } from "../format";
import { votesNeeded, type FeedEntry } from "../ledger";
import { StateTag } from "./StateTag";

const Case = ({ id }: { id?: bigint }) => (id === undefined ? null : <strong className="case-ref">case {id.toString()}</strong>);

function genericArgs(args: Record<string, unknown>, skip: string[] = []) {
  const parts = Object.entries(args)
    .filter(([k]) => !skip.includes(k))
    .map(([k, v]) => `${k}=${formatArg(v)}`);
  return parts.length ? `(${parts.join(", ")})` : "()";
}

/** Human-readable sentence for a feed entry (the acting state is rendered separately). */
export function describe(e: FeedEntry): ReactNode {
  const a = e.args;
  const c = e.countries;
  if (e.kind === "rejected") {
    return (
      <>
        tried <code>{e.name}</code> {e.caseId !== undefined ? <>on <Case id={e.caseId} /></> : genericArgs(a)}: <strong className="rejected-word">rejected</strong>
        {e.reason && (
          <span className="reason">
            {" "}({e.reason}){e.reasonNote && <span className="muted"> · {e.reasonNote}</span>}
          </span>
        )}
      </>
    );
  }
  if (e.kind === "deploy") {
    const founders = Number(a.founders ?? 0);
    return (
      <>
        deployed the ledger contract{founders > 0 && <> with {founders} founding member states</>}{" "}
        <span className="muted">· no special rights afterwards</span>
      </>
    );
  }
  if (e.kind === "call") {
    return (
      <>
        called <code>{e.name}</code>
        {genericArgs(a)}
      </>
    );
  }
  switch (e.name) {
    // The acting state of a registration is the state that joins (set by the ledger engine).
    case "StateRegistered": {
      const m = e.membership;
      if (m?.via === "founding") return <>joined as founding member</>;
      if (m?.via === "vote")
        return (
          <>
            admitted by majority vote{" "}
            <span className="muted">
              (proposal {m.proposalId?.toString()}, {m.votes} of {m.memberCount} votes)
            </span>
          </>
        );
      return <>joined as a member state</>;
    }
    case "MemberProposed":
      if (!e.membership) break;
      return (
        <>
          proposed <StateTag code={e.membership.country} /> as a new member <span className="muted">(proposal {e.membership.proposalId?.toString()})</span>
        </>
      );
    case "Voted": {
      const m = e.membership;
      if (!m || m.votes === undefined || m.memberCount === undefined) break;
      const needed = votesNeeded(m.memberCount);
      return (
        <>
          voted to admit {m.country ? <StateTag code={m.country} /> : "a new member"}{" "}
          <span className="muted">
            (proposal {m.proposalId?.toString()}: {m.votes} of {m.memberCount} votes
            {m.votes >= needed ? ", majority reached" : `, needs ${needed}`})
          </span>
        </>
      );
    }
    case "CaseCreated":
      return (
        <>
          recorded an offence as <Case id={e.caseId} />{" "}
          <span className="muted">
            (<StateTag code={c.registrationState} /> plate, cat. {String(a.category)} · {categoryLabel(Number(a.category))})
          </span>
        </>
      );
    case "KeeperNotified":
      return (
        <>
          notified the vehicle keeper for <Case id={e.caseId} />{" "}
          {typeof a.deadline === "bigint" && <span className="muted">(deadline {date(Number(a.deadline))})</span>}
        </>
      );
    case "DriverNominated":
      return (
        <>
          nominated a driver with a <StateTag code={c.licenceState} /> licence for <Case id={e.caseId} />
        </>
      );
    case "KeeperIsDriver":
      return (
        <>
          confirmed the keeper drove (<StateTag code={c.licenceState} /> licence) for <Case id={e.caseId} />
        </>
      );
    case "NominationAccepted":
      return (
        <>
          accepted the nomination for <Case id={e.caseId} /> <span className="muted">→ national law applies</span>
        </>
      );
    case "NominationRejected":
      return (
        <>
          rejected the nomination for <Case id={e.caseId} />
        </>
      );
    case "CaseContested":
      return (
        <>
          registered an appeal against <Case id={e.caseId} />
        </>
      );
    case "ContestResolved":
      return a.upheld ? (
        <>
          upheld the appeal on <Case id={e.caseId} /> <span className="muted">→ case revoked, penalty reversed</span>
        </>
      ) : (
        <>
          dismissed the appeal on <Case id={e.caseId} />
        </>
      );
    case "CasePaid":
      return (
        <>
          marked <Case id={e.caseId} /> as paid
        </>
      );
  }
  return (
    <>
      emitted <code>{e.name}</code>
      {genericArgs(a)}
    </>
  );
}
