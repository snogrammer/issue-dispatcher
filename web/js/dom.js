// DOM helpers. Every value from the API goes into the DOM as text (never
// innerHTML), so issue titles, branch names and log lines can't inject markup.
// Dynamic styles go through the CSSOM (el.style.setProperty): the page's CSP
// (style-src 'self') refuses style attributes.

/**
 * h("a", { href, class: "x", onclick }, "text", child) → element. Strings and
 * numbers become text nodes; null/false children are skipped.
 */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key === "class") el.className = value;
    else if (key === "dataset") Object.assign(el.dataset, value);
    else if (key in el && key !== "list") el[key] = value;
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const child of [children].flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

const SVG_NS = "http://www.w3.org/2000/svg";
export function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null) continue;
    el.setAttribute(key, String(value));
  }
  return append(el, children);
}

/** Replace an element's children. */
export function fill(el, ...children) {
  el.replaceChildren();
  return append(el, children);
}

/**
 * Fill `el` from `data` only when the data changed since the last fill.
 * Re-inserting nodes restarts their animations, so live refreshes that bring
 * nothing new leave the DOM alone.
 */
export function fillFrom(el, data, render) {
  const sig = JSON.stringify(data);
  if (el.dataset.sig === sig) return el;
  el.dataset.sig = sig;
  return fill(el, render(data));
}

/**
 * Keep one child per key in `parent`, rebuilding a child only when its item
 * changed, so unchanged children (and their animations) survive refreshes.
 */
export function keyed(parent, items, key, render) {
  const old = new Map([...parent.children].map((c) => [c.dataset.key, c]));
  const next = items.map((item) => {
    const k = key(item);
    const sig = JSON.stringify(item);
    const prior = old.get(k);
    if (prior?.dataset.sig === sig) return prior;
    const el = render(item);
    el.dataset.key = k;
    el.dataset.sig = sig;
    return el;
  });
  const current = [...parent.children];
  if (current.length !== next.length || current.some((c, i) => c !== next[i])) {
    parent.replaceChildren(...next);
  }
  return parent;
}

/** A CSS custom property set through the CSSOM. */
export function setVar(el, name, value) {
  el.style.setProperty(name, String(value));
  return el;
}

/** A stable, CSS-ident-safe slug for keys like "org/repo#12". */
export function slug(key) {
  return String(key)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
