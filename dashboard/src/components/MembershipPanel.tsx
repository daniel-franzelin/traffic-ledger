import { memo } from "react";
import { NODES } from "../config";
import { lower, shortHex } from "../decode";
import { plural } from "../format";
import { votesNeeded, type MembershipSnapshot, type ProposalView } from "../ledger";
import { StateTag } from "./StateTag";

const SHOWN = 3;

/**
 * Contract membership: who is a member state, and the proposals that admit new ones by majority
 * vote. Everything here is replayed from MemberProposed / Voted / StateRegistered events.
 */
export const MembershipPanel = memo(function MembershipPanel({ membership, loading }: { membership: MembershipSnapshot; loading: boolean }) {
  const n = membership.members.length;
  const needed = votesNeeded(n);
  const withNode = new Set(NODES.map((x) => x.state).filter(Boolean));
  const proposals = membership.proposals.slice(0, SHOWN);

  return (
    <section className="card panel membership" aria-label="Membership">
      <div className="panel__head">
        <h2>Membership</h2>
        <span className="muted">{loading && n === 0 ? "loading…" : `${plural(n, "member state")} · new ones need ${needed} of ${n} votes`}</span>
      </div>
      <div className="membership__body">
        <ul className="members-list">
          {membership.members.map((m) => (
            <li key={m.address} className="member" title={m.address}>
              <StateTag code={m.country} size="lg" />
              <span className="member__how muted">
                {m.via === "founding" ? "founding" : m.via === "vote" ? `voted in · proposal ${m.proposalId}` : "member"}
                {!withNode.has(m.country) && <> · no node yet</>}
              </span>
            </li>
          ))}
        </ul>
        {proposals.length === 0 ? (
          <p className="muted membership__none">No membership proposals yet.</p>
        ) : (
          <ul className="proposals">
            {proposals.map((p) => (
              <Proposal key={p.id.toString()} p={p} memberCount={n} />
            ))}
          </ul>
        )}
        {membership.proposals.length > SHOWN && (
          <p className="muted membership__more">+ {membership.proposals.length - SHOWN} older proposals</p>
        )}
      </div>
    </section>
  );
});

function Proposal({ p, memberCount }: { p: ProposalView; memberCount: number }) {
  // Open proposals are measured against today's member count, executed ones against the count at execution.
  const total = p.executed ? (p.memberCountAtExecution ?? memberCount) : memberCount;
  const needed = votesNeeded(total);
  const voters = new Set(p.voters.map((v) => lower(v.address)));
  return (
    <li className={`proposal proposal--${p.executed ? "done" : "open"}`}>
      <div className="proposal__top">
        <span className={`proposal__badge proposal__badge--${p.executed ? "done" : "open"}`}>
          <span aria-hidden>{p.executed ? "✓" : "◷"}</span> {p.executed ? "Admitted" : "Open"}
        </span>
        <span className="proposal__what">
          Proposal {p.id.toString()}: {p.country ? <StateTag code={p.country} /> : shortHex(p.node)}
        </span>
        <span className="proposal__tally mono">
          {p.votes} of {total}
          {!p.executed && <span className="muted">, needs {needed}</span>}
        </span>
      </div>
      <div className="proposal__meter" role="img" aria-label={`${p.votes} of ${total} votes, ${needed} needed`}>
        {Array.from({ length: Math.max(total, p.votes) }, (_, i) => (
          <span key={i} className={`seg${i < p.votes ? " seg--on" : ""}${i === needed - 1 ? " seg--threshold" : ""}`} />
        ))}
      </div>
      <p className="proposal__voters muted">
        proposed by {p.proposer.country ?? shortHex(p.proposer.address)}
        {p.voters.length > 0 && <> · voted: {p.voters.map((v) => v.country ?? shortHex(v.address)).join(", ")}</>}
        {!p.executed && voters.size < needed && <> · {plural(needed - voters.size, "more vote")} needed</>}
      </p>
    </li>
  );
}
