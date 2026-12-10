// Names and CSS-drawn flags for all EU member states (emoji flags don't render on Windows).
// Any code not listed here is shown as its plain code, without a flag.
// Flags with emblems are simplified to their stripes; the code is always written next to the flag.

export type Flag =
  | { direction: "vertical" | "horizontal"; colors: string[]; weights?: number[] }
  | { css: string };

export type CountryInfo = { name: string; flag: Flag };

const v = (...colors: string[]): Flag => ({ direction: "vertical", colors });
const h = (...colors: string[]): Flag => ({ direction: "horizontal", colors });

/** Nordic cross: vertical bar left of centre, horizontal bar in the middle. */
const nordic = (bg: string, cross: string): Flag => ({
  css:
    `linear-gradient(to right, transparent 28%, ${cross} 28% 44%, transparent 44%), ` +
    `linear-gradient(to bottom, transparent 40%, ${cross} 40% 60%, transparent 60%), ${bg}`,
});

export const COUNTRIES: Record<string, CountryInfo> = {
  AT: { name: "Austria", flag: h("#ed2939", "#ffffff", "#ed2939") },
  BE: { name: "Belgium", flag: v("#000000", "#fdda24", "#ef3340") },
  BG: { name: "Bulgaria", flag: h("#ffffff", "#00966e", "#d62612") },
  HR: { name: "Croatia", flag: h("#ff0000", "#ffffff", "#171796") },
  CY: { name: "Cyprus", flag: { css: "radial-gradient(ellipse 30% 22% at 50% 45%, #d57800 95%, transparent 100%), #ffffff" } },
  CZ: {
    name: "Czechia",
    flag: {
      css:
        "linear-gradient(to top right, #11457e 50%, transparent 50%) 0 0 / 50% 50% no-repeat, " +
        "linear-gradient(to bottom right, #11457e 50%, transparent 50%) 0 100% / 50% 50% no-repeat, " +
        "linear-gradient(to bottom, #ffffff 50%, #d7141a 50%)",
    },
  },
  DK: { name: "Denmark", flag: nordic("#c8102e", "#ffffff") },
  EE: { name: "Estonia", flag: h("#0072ce", "#000000", "#ffffff") },
  FI: { name: "Finland", flag: nordic("#ffffff", "#002f6c") },
  FR: { name: "France", flag: v("#0055a4", "#ffffff", "#ef4135") },
  DE: { name: "Germany", flag: h("#000000", "#dd0000", "#ffce00") },
  GR: {
    name: "Greece",
    flag: {
      css:
        "linear-gradient(#0d5eaf, #0d5eaf) 0 0 / 40% 56% no-repeat, " +
        "repeating-linear-gradient(to bottom, #0d5eaf 0 11.1%, #ffffff 11.1% 22.2%)",
    },
  },
  HU: { name: "Hungary", flag: h("#ce2939", "#ffffff", "#477050") },
  IE: { name: "Ireland", flag: v("#169b62", "#ffffff", "#ff883e") },
  IT: { name: "Italy", flag: v("#009246", "#ffffff", "#ce2b37") },
  LV: { name: "Latvia", flag: { direction: "horizontal", colors: ["#9e3039", "#ffffff", "#9e3039"], weights: [2, 1, 2] } },
  LT: { name: "Lithuania", flag: h("#fdb913", "#006a44", "#c1272d") },
  LU: { name: "Luxembourg", flag: h("#ed2939", "#ffffff", "#00a1de") },
  MT: { name: "Malta", flag: v("#ffffff", "#cf142b") },
  NL: { name: "Netherlands", flag: h("#ae1c28", "#ffffff", "#21468b") },
  PL: { name: "Poland", flag: h("#ffffff", "#dc143c") },
  PT: { name: "Portugal", flag: { direction: "vertical", colors: ["#006600", "#ff0000"], weights: [2, 3] } },
  RO: { name: "Romania", flag: v("#002b7f", "#fcd116", "#ce1126") },
  SK: { name: "Slovakia", flag: h("#ffffff", "#0b4ea2", "#ee1c25") },
  SI: { name: "Slovenia", flag: h("#ffffff", "#005da4", "#ed1c24") },
  ES: { name: "Spain", flag: { direction: "horizontal", colors: ["#aa151b", "#f1bf00", "#aa151b"], weights: [1, 2, 1] } },
  SE: { name: "Sweden", flag: nordic("#006aa7", "#fecc02") },
};

/** CSS background for a flag. */
export function flagBackground(f: Flag): string {
  if ("css" in f) return f.css;
  const weights = f.weights ?? f.colors.map(() => 1);
  const total = weights.reduce((a, b) => a + b, 0);
  let acc = 0;
  const stops = f.colors.map((col, i) => {
    const start = (acc / total) * 100;
    acc += weights[i];
    return `${col} ${start}% ${(acc / total) * 100}%`;
  });
  return `linear-gradient(${f.direction === "vertical" ? "to right" : "to bottom"}, ${stops.join(", ")})`;
}
