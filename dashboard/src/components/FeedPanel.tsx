import { memo } from "react";
import { FEED_LIMIT } from "../config";
import { clock } from "../format";
import type { FeedEntry } from "../ledger";
import { describe } from "./describe";
import { StateTag } from "./StateTag";

export const FeedPanel = memo(function FeedPanel({ feed }: { feed: FeedEntry[] }) {
  const visible = feed.slice(-FEED_LIMIT).reverse(); // newest first
  const rejected = feed.filter((e) => e.kind === "rejected").length;
  return (
    <section className="card panel feed" aria-label="Activity">
      <div className="panel__head">
        <h2>Activity</h2>
        <span className="muted">
          {feed.length} entries{rejected > 0 && <> · <span className="rejected-word">{rejected} rejected</span></>}
        </span>
      </div>
      <ol className="panel__body feed__list">
        {visible.length === 0 && <li className="empty">No activity yet.</li>}
        {visible.map((e) => (
          <FeedItem key={e.key} e={e} />
        ))}
      </ol>
    </section>
  );
});

const FeedItem = memo(function FeedItem({ e }: { e: FeedEntry }) {
  return (
    <li className={`feed__item feed__item--${e.kind}${e.live ? " feed__item--live" : ""}`}>
      <span className="feed__time mono">{clock(e.time)}</span>
      <span className="feed__actor">
        {e.kind === "rejected" && <span className="feed__x" aria-label="rejected">✕</span>}
        {e.actor.country ? <StateTag code={e.actor.country} /> : <span className="actor-label">{e.actor.label}</span>}
      </span>
      <span className="feed__text">{describe(e)}</span>
    </li>
  );
});
