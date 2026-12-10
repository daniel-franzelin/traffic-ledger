import { shortHex } from "../decode";
import { duration, plural } from "../format";
import { chainHealth, pendingValidatorVotes, quorum, type NetworkSnapshot, type NodeStatus } from "../network";
import { ROUND_TIMEOUT_S, SYNC_LAG_BLOCKS } from "../config";
import { StateTag } from "./StateTag";

type Props = { network: NetworkSnapshot; now: number };

export function NetworkPanel({ network, now }: Props) {
  return (
    // Up to 5 nodes: one row with the chain and replication cards beside them. More: those two
    // cards stack, so the node cards get the width.
    <section className={`network${network.nodes.length > 5 ? " network--many" : ""}`} aria-label="Network">
      <div className="nodes" style={{ "--n": network.nodes.length } as React.CSSProperties}>
        {network.nodes.map((n) => (
          <NodeCard key={n.config.id} node={n} network={network} now={now} />
        ))}
      </div>
      <ChainCard network={network} now={now} />
      <ConsistencyCard network={network} />
    </section>
  );
}

function NodeCard({ node, network, now }: { node: NodeStatus; network: NetworkSnapshot; now: number }) {
  const behind = node.state === "online" && network.head !== null && node.head !== undefined ? network.head - node.head : 0n;
  const syncing = behind > SYNC_LAG_BLOCKS;
  const state = node.state === "online" ? (syncing ? "syncing" : "online") : node.state;
  const label = { online: "Online", syncing: "Syncing", offline: "Offline", connecting: "Connecting" }[state];
  const icon = { online: "●", syncing: "◐", offline: "✕", connecting: "○" }[state];
  const isValidator = node.validator && network.validators?.includes(node.validator);

  return (
    <article className={`card node node--${state}`}>
      <div className="node__top">
        <span className={`pill pill--${state}`}>
          <span aria-hidden>{icon}</span> {label}
        </span>
        <span className="node__id">{node.config.id}</span>
      </div>
      <div className="node__operator">
        {node.config.state ? <StateTag code={node.config.state} size="lg" /> : null}
        <span className="node__name">
          {node.config.operator}
          {node.config.note && <span className="node__note">{node.config.note}</span>}
        </span>
      </div>
      <dl className="node__stats">
        <div>
          <dt>Block</dt>
          <dd className="mono">{node.head !== undefined ? `#${node.head}` : "—"}</dd>
        </div>
        <div>
          <dt>Peers</dt>
          <dd className="mono">{node.state === "online" && node.peers !== undefined ? node.peers : "—"}</dd>
        </div>
      </dl>
      <p className="node__foot" title={node.validator ? `validator address ${node.validator}` : undefined}>
        {node.state === "offline" && <>offline for {duration(now - node.since)}</>}
        {node.state === "online" && syncing && <>{behind.toString()} blocks behind, catching up</>}
        {node.state === "online" && !syncing && (isValidator ? <>✓ QBFT validator</> : node.validator ? <>not a validator (yet)</> : <>up for {duration(now - node.since)}</>)}
        {node.state === "connecting" && <>waiting for first response…</>}
      </p>
    </article>
  );
}

function ChainCard({ network, now }: Props) {
  const h = chainHealth(network, now);
  const since = h.sinceBlock !== null ? duration(h.sinceBlock) : "—";
  const status = {
    advancing: { cls: "good", icon: "▶", text: `Blocks advancing · last ${since} ago` },
    waiting: { cls: "warn", icon: "⏸", text: `Waiting for next block · ${since}` },
    stalled: { cls: "bad", icon: "■", text: `Stalled for ${since}` },
    unreachable: { cls: "bad", icon: "✕", text: "No node reachable" },
  }[h.level];

  let explain: string | null = null;
  if (h.quorumLost && h.level !== "advancing") {
    explain = `Only ${h.reachable} of ${h.validators} validators online, a block needs ${h.quorum} signatures.`;
  } else if (h.level === "stalled") {
    explain = `Quorum is back. Validators wait for the QBFT round timer (${ROUND_TIMEOUT_S} s, doubling every round), so recovery can take a minute or more.`;
  } else if (h.level === "waiting") {
    explain = "Probably a round change: this round's proposer is offline.";
  }

  return (
    <article className="card chain">
      <h2>Chain</h2>
      <div className="chain__head mono">{network.head !== null ? `#${network.head}` : "—"}</div>
      <p className={`chain__status chain__status--${status.cls}`}>
        <span aria-hidden>{status.icon}</span> {status.text}
      </p>
      {explain && <p className={`chain__explain chain__explain--${status.cls}`}>{explain}</p>}
      <dl className="chain__facts">
        <div>
          <dt>Validators</dt>
          <dd>{h.validators !== null ? `${h.validators} · quorum ${h.quorum}` : "—"}</dd>
        </div>
        <div>
          <dt>Online</dt>
          <dd>
            {h.reachable ?? "—"} / {h.validators ?? network.nodes.length}
            {h.validators !== null && h.quorum !== null && <span className="muted"> · tolerates {plural(h.validators - h.quorum, "failure")}</span>}
          </dd>
        </div>
      </dl>
      <ValidatorVotes network={network} />
    </article>
  );
}

function ConsistencyCard({ network }: { network: NetworkSnapshot }) {
  const c = network.consistency;
  const ok = c?.rows.filter((r) => !r.error) ?? [];
  return (
    <article className="card consistency">
      <h2>Replication check</h2>
      {!c || ok.length === 0 ? (
        <p className="muted">Waiting for nodes…</p>
      ) : (
        <>
          <p className={`chain__status chain__status--${c.agree ? "good" : "bad"}`}>
            <span aria-hidden>{c.agree ? "✓" : "✕"}</span>{" "}
            {c.agree ? (ok.length === 1 ? "Only 1 node to compare" : `All ${ok.length} nodes agree`) : "Nodes disagree"}
          </p>
          <p className="consistency__detail">
            at block <span className="mono">#{c.height.toString()}</span>
            {c.agree && ok[0] && (
              <>
                : hash <span className="mono">{shortHex(ok[0].hash ?? "")}</span>
                {ok[0].nextId !== undefined && <>, {plural(Number(ok[0].nextId), "case")}</>}
              </>
            )}
          </p>
          {!c.agree && (
            <ul className="consistency__rows">
              {c.rows.map((r) => (
                <li key={r.id}>
                  {r.id}: {r.error ? r.error : <span className="mono">{shortHex(r.hash ?? "")} · {r.nextId?.toString() ?? "?"} cases</span>}
                </li>
              ))}
            </ul>
          )}
          {c.lagging.map((l) => (
            <p key={l.id} className="muted">
              {l.id} catching up ({l.behind.toString()} blocks behind)
            </p>
          ))}
        </>
      )}
    </article>
  );
}

/**
 * Validator votes queued on the nodes (qbft_proposeValidatorVote). A candidate joins the QBFT
 * validator set once more than half of the validators have voted for it in their blocks.
 */
function ValidatorVotes({ network }: { network: NetworkSnapshot }) {
  const current = network.validators ?? [];
  const votes = pendingValidatorVotes(network).filter((v) => v.add !== current.includes(v.address));
  if (votes.length === 0) return null;
  const n = current.length;
  const needed = Math.floor(n / 2) + 1;
  const nameOf = (a: string) => {
    const node = network.nodes.find((x) => x.validator === a);
    return node ? `${node.config.id}${node.config.state ? ` (${node.config.state})` : ""}` : shortHex(a);
  };
  return (
    <div className="validator-votes">
      {votes.map((v) => (
        <p key={`${v.address}:${v.add}`}>
          <span aria-hidden>{v.add ? "+" : "−"}</span> Vote to {v.add ? "add" : "remove"} <strong>{nameOf(v.address)}</strong> as validator:{" "}
          queued on {v.nodes.join(", ")} <span className="muted">({v.nodes.length} of {n}, needs {needed}; quorum would become {quorum(n + (v.add ? 1 : -1))})</span>
        </p>
      ))}
    </div>
  );
}
