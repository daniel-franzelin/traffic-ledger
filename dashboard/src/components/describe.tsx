import type { ReactNode } from "react";
import { formatArg } from "../decode";
import { categoryLabel, date } from "../format";
import type { FeedEntry } from "../ledger";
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
  if (e.kind === "call") {
    return (
      <>
        called <code>{e.name}</code>
        {genericArgs(a)}
      </>
    );
  }
  switch (e.name) {
    case "StateRegistered":
      return (
        <>
          registered <StateTag code={c.country} /> as a member state
        </>
      );
    // Membership voting (in progress in the contract). Falls back to the generic text if the args differ.
    case "MemberProposed":
      if (c.country === undefined) break;
      return (
        <>
          proposed <StateTag code={c.country} /> as a new member{" "}
          {a.proposalId !== undefined && <span className="muted">(proposal {String(a.proposalId)})</span>}
        </>
      );
    case "Voted":
      if (a.proposalId === undefined) break;
      return <>voted for proposal {String(a.proposalId)}</>;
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
