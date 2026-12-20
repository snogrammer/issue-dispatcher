// The dashboard's icon set: authored 24×24 line icons, one 1.5px stroke,
// round caps, drawn in currentColor so they take their text's colour.

import { s } from "./dom.js";

const PATHS = {
  overview: ["M4 4h7v7H4z", "M13 4h7v4h-7z", "M13 10h7v10h-7z", "M4 13h7v7H4z"],
  projects: ["M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"],
  activity: ["M3 12h4l2.5-6 5 12 2.5-6h4"],
  runs: ["M4 20V10", "M10 20V4", "M16 20v-7", "M21 20H3"],
  config: ["M4 7h10", "M18 7h2", "M4 17h4", "M12 17h8", "M16 5v4", "M10 15v4"],
  logs: ["M4 5h16v14H4z", "M7.5 9.5l2.5 2.5-2.5 2.5", "M12.5 15h4"],
  external: ["M14 4h6v6", "M20 4l-9 9", "M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"],
  back: ["M19 12H5", "M11 6l-6 6 6 6"],
  arrow: ["M5 12h14", "M13 6l6 6-6 6"],
  search: ["M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z", "M15.5 15.5L20 20"],
  pause: ["M8 5v14", "M16 5v14"],
  play: ["M7 5l12 7-12 7z"],
  refresh: ["M20 12a8 8 0 1 1-2.34-5.66", "M20 4v4.5h-4.5"],
  check: ["M5 12.5l4.5 4.5L19 7.5"],
  close: ["M6 6l12 12", "M18 6L6 18"],
  alert: ["M12 4l9 16H3z", "M12 10v4", "M12 17v.01"],
  branch: [
    "M7 4v10",
    "M7 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
    "M17 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
    "M17 10c0 4-10 2-10 6",
  ],
  pr: [
    "M6 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
    "M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
    "M18 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
    "M6 8v8",
    "M18 16V9a2 2 0 0 0-2-2h-4",
    "M14 5l-2 2 2 2",
  ],
  clock: ["M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16z", "M12 8v4l2.5 2.5"],
  command: ["M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3z"],
  copy: ["M9 9h10v10H9z", "M15 9V5H5v10h4"],
  logout: ["M15 5h3a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-3", "M10 8l-4 4 4 4", "M6 12h10"],
  bolt: ["M13 3L5 13h6l-1 8 8-10h-6z"],
  queue: ["M5 7h14", "M5 12h14", "M5 17h9"],
  dot: ["M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z"],
  stop: ["M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16z", "M6.5 6.5l11 11"],
  list: ["M9 6h11", "M9 12h11", "M9 18h11", "M4.5 6h.01", "M4.5 12h.01", "M4.5 18h.01"],
  board: ["M4 5h4v14H4z", "M10 5h4v9h-4z", "M16 5h4v11h-4z"],
};

/** An icon element; decorative unless given a label. */
export function icon(name, { label, size = 16, cls = "" } = {}) {
  const svg = s(
    "svg",
    {
      viewBox: "0 0 24 24",
      width: size,
      height: size,
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 1.5,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      class: `icon ${cls}`.trim(),
      "aria-hidden": label ? undefined : "true",
      role: label ? "img" : undefined,
      "aria-label": label,
    },
    (PATHS[name] ?? PATHS.dot).map((d) => s("path", { d })),
  );
  return svg;
}
