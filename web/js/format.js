// Number, money and time formatting shared by every page.

export const usd = (n) =>
  n === null || n === undefined
    ? "—"
    : `$${Number(n).toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: Math.abs(n) < 1 && n !== 0 ? 3 : 2,
      })}`;

export const num = (n) => (n === null || n === undefined ? "—" : Number(n).toLocaleString());

/** Compact token counts: 12.4k, 3.1M. */
export function compact(n) {
  if (n === null || n === undefined) return "—";
  return Number(n).toLocaleString(undefined, { notation: "compact", maximumFractionDigits: 1 });
}

export const plural = (n, word, many = `${word}s`) => `${num(n)} ${n === 1 ? word : many}`;
export const runCount = (n) => plural(n, "run");

export function duration(ms) {
  if (!(ms > 0)) ms = 0;
  const sec = Math.round(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ${sec % 60}s`;
  const hr = Math.floor(min / 60);
  if (hr < 48) return `${hr}h ${min % 60}m`;
  return `${Math.floor(hr / 24)}d ${hr % 24}h`;
}

/** Short relative time: "now", "4m", "3h", "2d". */
export function shortAgo(iso) {
  if (!iso) return "—";
  const sec = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 45) return "now";
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.round(min / 60);
  if (hr < 48) return `${hr}h`;
  return `${Math.round(hr / 24)}d`;
}

/** "4m 2s ago", "3h 10m ago", "2d 4h ago": days from 24 hours on. */
export function ago(iso) {
  if (!iso) return "—";
  const ms = Date.now() - new Date(iso).getTime();
  const hr = Math.floor(ms / 3_600_000);
  return hr >= 24 ? `${Math.floor(hr / 24)}d ${hr % 24}h ago` : `${duration(ms)} ago`;
}
export const until = (iso) => duration(new Date(iso).getTime() - Date.now());
export const when = (iso) => (iso ? new Date(iso).toLocaleString() : "—");
export const clock = (iso) =>
  iso ? new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : "";

export function runDuration(run) {
  const end = run.endedAt ? new Date(run.endedAt).getTime() : Date.now();
  return duration(end - new Date(run.startedAt).getTime());
}

/** "Today", "Yesterday", or a date, for grouping a timeline. */
export function dayLabel(iso) {
  const date = new Date(iso);
  const today = new Date();
  const start = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((start(today) - start(date)) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return date.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}

/** Success share of finished runs, or null with nothing finished. */
export function successRate(exits) {
  const finished = Object.values(exits ?? {}).reduce((a, b) => a + b, 0);
  return finished === 0 ? null : (exits.success ?? 0) / finished;
}

export const pct = (r) => (r === null || r === undefined ? "—" : `${Math.round(r * 100)}%`);
