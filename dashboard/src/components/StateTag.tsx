import { stateByCode } from "../config";

/** Country code with a small CSS-drawn flag. The code is always written out, never flag-only. */
export function StateTag({ code, size = "md", title }: { code: string | null | undefined; size?: "md" | "lg"; title?: string }) {
  if (!code) {
    return (
      <span className={`state-tag state-tag--${size} state-tag--empty`} title={title ?? "not known yet"}>
        <span className="flag flag--empty" aria-hidden />
        <span className="state-tag__code">—</span>
      </span>
    );
  }
  const s = stateByCode(code);
  const f = s?.flag;
  let background = "var(--neutral-fill)";
  if (f) {
    const weights = f.weights ?? f.colors.map(() => 1);
    const total = weights.reduce((a, b) => a + b, 0);
    let acc = 0;
    const stops = f.colors.map((col, i) => {
      const start = (acc / total) * 100;
      acc += weights[i];
      return `${col} ${start}% ${(acc / total) * 100}%`;
    });
    background = `linear-gradient(${f.direction === "vertical" ? "to right" : "to bottom"}, ${stops.join(", ")})`;
  }
  return (
    <span className={`state-tag state-tag--${size}`} title={title ?? s?.name ?? code}>
      <span className="flag" style={{ background }} aria-hidden />
      <span className="state-tag__code">{code}</span>
    </span>
  );
}
