import { statusName } from "../decode";

// Colour per status name (not index), so a reordered or extended enum keeps its colours.
// Unknown statuses fall back to a neutral style; the name is always written in the badge.
const COLOR: Record<string, string> = {
  Created: "var(--c-blue)",
  KeeperNotified: "var(--c-violet)",
  DriverNominated: "var(--c-yellow)",
  DriverAccepted: "var(--c-aqua)",
  DriverRejected: "var(--c-magenta)",
  Contested: "var(--c-orange)",
  Revoked: "var(--c-grey)",
  Paid: "var(--c-green)",
};

/** "DriverAccepted" -> "Driver accepted" */
export const humanize = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase()).replace(/ ([A-Z])/g, (_, c: string) => ` ${c.toLowerCase()}`);

export function StatusBadge({ status }: { status: number }) {
  const name = statusName(status);
  const color = COLOR[name];
  return (
    <span className={`badge${color ? "" : " badge--unknown"}`} style={color ? ({ "--badge": color } as React.CSSProperties) : undefined}>
      <span className="badge__dot" aria-hidden />
      {humanize(name)}
    </span>
  );
}
