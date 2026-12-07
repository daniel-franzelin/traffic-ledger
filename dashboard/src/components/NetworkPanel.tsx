import { shortHex } from "../decode";
import { duration, plural } from "../format";
import type { LedgerSnapshot } from "../ledger";
import { chainHealth, type NetworkSnapshot, type NodeStatus } from "../network";
import { ROUND_TIMEOUT_S, SYNC_LAG_BLOCKS } from "../config";
import { StateTag } from "./StateTag";

type Props = { network: NetworkSnapshot; ledger: LedgerSnapshot; now: number };

export function NetworkPanel({ network, ledger, now }: Props) {
  return (
    <section className="network" aria-label="Network">
      <div className="nodes">
        {network.nodes.map((n) => (
          <NodeCard key={n.config.id} node={n} network={network} now={now} />
        ))}
      </div>
      <ChainCard network={network} ledger={ledger} now={now} />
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
        <span>{node.config.operator}</span>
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
      <p className="node__foot">
        {node.state === "offline" && <>offline for {duration(now - node.since)}</>}
        {node.state === "online" && syncing && <>{behind.toString()} blocks behind, catching up</>}
        {node.state === "online" && !syncing && (isValidator ? <>validator {shortHex(node.validator!)}</> : node.validator ? <>not a validator</> : <>up for {duration(now - node.since)}</>)}
        {node.state === "connecting" && <>waiting for first response…</>}
      </p>
    </article>
  );
}

function ChainCard({ network, ledger, now }: Props) {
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
        <div>
          <dt>Members</dt>
          <dd className="members">
            {ledger.members.length ? ledger.members.map((m) => <StateTag key={m.address} code={m.country} />) : "—"}
          </dd>
        </div>
      </dl>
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
