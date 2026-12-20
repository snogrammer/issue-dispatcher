// Charts: daily cost bars, horizontal cost bars, and the run-outcome split.
// History is a solid accent fill; only running segments carry the live
// gradient. Text stays in theme cuts.

import { h, s, setVar } from "./dom.js";
import { compact, runCount, usd, num } from "./format.js";

export function dayChart(byDay, since, days, { label = "Daily cost" } = {}) {
  const values = new Map(byDay.map((d) => [d.day, d]));
  const bars = [];
  const start = new Date(since).getTime();
  for (let i = 0; i < days; i++) {
    const day = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
    bars.push({ day, cost: values.get(day)?.costUsd ?? 0, runs: values.get(day)?.runs ?? 0 });
  }
  const max = Math.max(...bars.map((b) => b.cost), 0.01);
  const W = 720;
  const H = 200;
  const pad = { l: 48, r: 8, t: 12, b: 24 };
  const bw = (W - pad.l - pad.r) / bars.length;
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const total = bars.reduce((a, b) => a + b.cost, 0);
  return h(
    "div",
    { class: "chart" },
    s(
      "svg",
      {
        viewBox: `0 0 ${W} ${H}`,
        role: "img",
        "aria-label": `${label} over the last ${days} days, ${usd(total)} in total`,
      },
      [0, 0.5, 1].map((f) => [
        s("line", { class: "grid-line", x1: pad.l, x2: W - pad.r, y1: y(max * f), y2: y(max * f) }),
        s(
          "text",
          { class: "axis", x: pad.l - 8, y: y(max * f) + 4, "text-anchor": "end" },
          usd(max * f),
        ),
      ]),
      bars.map((b, i) => {
        const height = Math.max(H - pad.b - y(b.cost), b.cost > 0 ? 2 : 0);
        const g = s(
          "g",
          { class: "bar-g" },
          s("rect", {
            class: "bar-hit",
            x: pad.l + i * bw,
            y: pad.t,
            width: bw,
            height: H - pad.t - pad.b,
          }),
          s("rect", {
            class: "bar",
            x: pad.l + i * bw + 1.5,
            y: H - pad.b - height,
            width: Math.max(bw - 3, 1),
            height,
            rx: Math.min(3, bw / 3),
          }),
          s("title", {}, `${b.day}: ${usd(b.cost)} · ${runCount(b.runs)}`),
        );
        return g;
      }),
      s("text", { class: "axis", x: pad.l, y: H - 6 }, bars[0]?.day ?? ""),
      s(
        "text",
        { class: "axis", x: W - pad.r, y: H - 6, "text-anchor": "end" },
        bars.at(-1)?.day ?? "",
      ),
    ),
  );
}

export function hbars(items, emptyText = "No runs in this period.") {
  if (items.length === 0) return h("p", { class: "empty-line" }, emptyText);
  const max = Math.max(...items.map((i) => i.costUsd), 0.0001);
  return h(
    "div",
    { class: "hbars" },
    items.map((item) =>
      h(
        "div",
        { class: "hbar" },
        h(
          "div",
          { class: "hbar-top" },
          h("span", { class: "hbar-label" }, item.labelEl ?? item.label),
          h("span", { class: "hbar-value" }, usd(item.costUsd)),
        ),
        h(
          "div",
          { class: "track" },
          setVar(
            h("div", { class: "fill" }),
            "--w",
            `${Math.max((item.costUsd / max) * 100, item.costUsd > 0 ? 1.5 : 0)}%`,
          ),
        ),
        h(
          "div",
          { class: "hbar-sub" },
          `${runCount(item.runs)} · ${compact(item.inputTokens + item.outputTokens)} tokens`,
        ),
      ),
    ),
  );
}

const OUTCOMES = [
  ["success", "succeeded"],
  ["error", "errored"],
  ["timeout", "timed out"],
  ["rate_limited", "rate limited"],
  ["aborted", "aborted"],
];

/** A stacked bar of run outcomes, with a text summary for screen readers. */
export function outcomeBar(exits, running = 0) {
  const parts = OUTCOMES.map(([key, word]) => ({ key, word, n: exits?.[key] ?? 0 })).filter(
    (p) => p.n > 0,
  );
  if (running > 0) parts.push({ key: "running", word: "running", n: running });
  const total = parts.reduce((a, p) => a + p.n, 0);
  const summary = total === 0 ? "No runs" : parts.map((p) => `${num(p.n)} ${p.word}`).join(", ");
  return h(
    "div",
    { class: "outcomes", role: "img", "aria-label": summary, title: summary },
    total === 0
      ? h("span", { class: "seg none" })
      : parts.map((p) => setVar(h("span", { class: `seg ${p.key}` }), "--n", p.n)),
  );
}
