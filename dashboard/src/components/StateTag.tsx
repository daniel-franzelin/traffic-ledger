import { countryName } from "../config";
import { COUNTRIES, flagBackground } from "../countries";

/**
 * Country code with a small CSS-drawn flag. The code is always written out, never flag-only.
 * Codes without a known flag are shown as plain text.
 */
export function StateTag({ code, size = "md", title }: { code: string | null | undefined; size?: "md" | "lg"; title?: string }) {
  if (!code) {
    return (
      <span className={`state-tag state-tag--${size} state-tag--empty`} title={title ?? "not known yet"}>
        <span className="flag flag--empty" aria-hidden />
        <span className="state-tag__code">—</span>
      </span>
    );
  }
  const flag = COUNTRIES[code]?.flag;
  return (
    <span className={`state-tag state-tag--${size}`} title={title ?? countryName(code)}>
      {flag && <span className="flag" style={{ background: flagBackground(flag) }} aria-hidden />}
      <span className="state-tag__code">{code}</span>
    </span>
  );
}
