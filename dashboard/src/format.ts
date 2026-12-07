// Formatters are created once: toLocale*String builds a new one per call, which is slow.
const timeFmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

export const clock = (unixSeconds: number) => timeFmt.format(unixSeconds * 1000);
export const date = (unixSeconds: number) => dateFmt.format(unixSeconds * 1000);

/** "4 s", "2 min 5 s", "1 h 3 min" */
export function duration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${s % 60} s`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

export const CATEGORY_LABEL: Record<number, string> = { 1: "minor", 2: "medium", 3: "severe" };
export const categoryLabel = (c: number) => CATEGORY_LABEL[c] ?? `category ${c}`;

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
