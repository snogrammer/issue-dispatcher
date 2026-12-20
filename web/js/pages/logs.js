// Logs: the last 1,000 lines, then live over server-sent events.

import { h } from "../dom.js";
import { icon } from "../icons.js";
import { api, loadSession, toast } from "../api.js";
import { pageHead } from "../ui.js";

const LEVELS = ["trace", "debug", "info", "warn", "error", "fatal"];

export function logsPage() {
  const box = h("div", { class: "logs", role: "log", "aria-live": "off" });
  let minLevel = "debug";
  let search = "";
  let paused = false;
  const MAX = 1000;

  const lineEl = (raw) => {
    let entry;
    try {
      entry = JSON.parse(raw);
    } catch {
      entry = { msg: raw };
    }
    const { time, level, msg, ...fields } = entry;
    const extra = Object.keys(fields).length ? ` ${JSON.stringify(fields)}` : "";
    const el = h(
      "div",
      { class: "log-line" },
      h("span", { class: "t", title: time ?? "" }, time ? new Date(time).toLocaleTimeString() : ""),
      h("span", { class: `lv ${level ?? ""}` }, level ?? ""),
      h("span", { class: "m" }, msg ?? "", h("span", { class: "f" }, extra)),
    );
    el.dataset.level = level ?? "info";
    el.dataset.text = raw.toLowerCase();
    return el;
  };
  const visible = (el) =>
    LEVELS.indexOf(el.dataset.level) >= LEVELS.indexOf(minLevel) &&
    (search === "" || el.dataset.text.includes(search));
  const refilter = () => {
    for (const el of box.children) el.hidden = !visible(el);
  };
  const add = (raw) => {
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    const el = lineEl(raw);
    el.hidden = !visible(el);
    box.append(el);
    while (box.children.length > MAX) box.firstChild.remove();
    if (atBottom && !paused) box.scrollTop = box.scrollHeight;
  };

  const pending = [];
  const source = new EventSource("/api/logs/stream");
  source.onmessage = (event) => {
    if (paused) pending.push(event.data);
    else add(event.data);
  };
  // A 401 closes the stream for good; network blips reconnect on their own.
  source.onerror = () => {
    if (source.readyState === EventSource.CLOSED) void loadSession();
  };
  api("/api/logs")
    .then((data) => {
      for (const line of data.lines) add(line);
      box.scrollTop = box.scrollHeight;
    })
    .catch((error) => toast(error.message, true));

  const pauseButton = h(
    "button",
    {
      type: "button",
      onclick: () => {
        paused = !paused;
        pauseButton.replaceChildren(icon(paused ? "play" : "pause"), paused ? "Resume" : "Pause");
        pauseButton.classList.toggle("on", paused);
        if (!paused) {
          for (const line of pending.splice(0)) add(line);
          box.scrollTop = box.scrollHeight;
        }
      },
    },
    icon("pause"),
    "Pause",
  );

  const count = h("span", { class: "count-badge" }, "live");
  const controls = [
    h(
      "select",
      {
        "aria-label": "Minimum level",
        onchange: (e) => {
          minLevel = e.target.value;
          refilter();
        },
      },
      LEVELS.slice(1).map((level) =>
        h("option", { value: level, selected: level === minLevel }, `${level}+`),
      ),
    ),
    h("input", {
      type: "search",
      placeholder: "Filter text",
      "aria-label": "Filter text",
      oninput: (e) => {
        search = e.target.value.toLowerCase();
        refilter();
      },
    }),
    pauseButton,
    h("button", { type: "button", class: "ghost", onclick: () => box.replaceChildren() }, "Clear"),
  ];

  return {
    nodes: [
      pageHead("Logs", {
        extra: [count],
        actions: controls,
        sub: "Live, newest at the bottom. Secrets are redacted before they get here.",
      }),
      box,
    ],
    teardown: () => source.close(),
  };
}
