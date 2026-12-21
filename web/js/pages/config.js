// Config: every runtime setting with its value and source, editable; the
// env/file-only settings listed below. Saves apply without a restart.

import { h } from "../dom.js";
import { api, hooks, toast, write, session } from "../api.js";
import { fieldRow } from "../fields.js";
import { card, empty, pageHead, sourceBadge, table } from "../ui.js";

const route = () => hooks.rerender();

export async function configPage() {
  if (session && !session.configEditable) {
    return [pageHead("Config"), empty("Config isn't available from this server.")];
  }
  const config = await api("/api/config");

  /** Working copy of the override document. */
  const overrides = structuredClone(config.overrides);
  const original = JSON.stringify(overrides);
  const status = h("span", { class: "muted" });
  const errors = h("p", { class: "error", hidden: true });
  const saveButton = h(
    "button",
    { type: "submit", class: "primary", disabled: true },
    "Save & apply",
  );
  const discard = h(
    "button",
    { type: "button", class: "ghost", onclick: route, disabled: true },
    "Discard",
  );
  const fields = new Map();

  /** Only what this page changed, so a save can't undo one made elsewhere meanwhile. */
  const changes = () => ({
    set: Object.fromEntries(
      Object.entries(overrides).filter(
        ([key, value]) => JSON.stringify(value) !== JSON.stringify(config.overrides[key]),
      ),
    ),
    reset: Object.keys(config.overrides).filter((key) => !Object.hasOwn(overrides, key)),
  });

  const dirty = () => {
    const changed = JSON.stringify(overrides) !== original;
    saveButton.disabled = !changed;
    discard.disabled = !changed;
    status.textContent = changed
      ? "Unsaved changes. Saved values apply to the running dispatcher without a restart."
      : "Values set here override env and the config file.";
    for (const [key, field] of fields)
      field.classList.toggle(
        "changed",
        JSON.stringify(overrides[key]) !== JSON.stringify(config.overrides[key]),
      );
  };

  const field = (entry) => {
    const overridden = Object.hasOwn(overrides, entry.key);
    const el = fieldRow({
      entry,
      value: overridden ? overrides[entry.key] : entry.value,
      onChange: (value) => {
        overrides[entry.key] = value;
        errors.hidden = true;
        dirty();
      },
      onError: (message) => {
        errors.textContent = message;
        errors.hidden = false;
        dirty();
      },
      resetTitle: "Remove the dashboard override and use env/file/default",
      onReset: overridden
        ? () => {
            Reflect.deleteProperty(overrides, entry.key);
            dirty();
          }
        : undefined,
    });
    fields.set(entry.key, el);
    return el;
  };

  const groups = new Map();
  for (const entry of config.editable) {
    if (!groups.has(entry.group)) groups.set(entry.group, []);
    groups.get(entry.group).push(entry);
  }

  const form = h(
    "form",
    {
      onsubmit: async (event) => {
        event.preventDefault();
        if (!errors.hidden) return;
        saveButton.disabled = true;
        try {
          const result = await write("Saved", "/api/config", {
            method: "PATCH",
            body: changes(),
          });
          toast(
            result.changed.length
              ? `Applied: ${result.changed.join(", ")}`
              : "Saved; nothing changed",
          );
          route();
        } catch (error) {
          errors.textContent = error.message;
          errors.hidden = false;
          dirty();
        }
      },
    },
    [...groups].map(([group, entries]) => card(group, entries.map(field))),
    h(
      "div",
      { class: "savebar" },
      h("div", { class: "grow" }, status, errors),
      discard,
      saveButton,
    ),
  );
  queueMicrotask(dirty);

  return [
    pageHead("Config", {
      extra: [
        h(
          "span",
          { class: "count-badge mono" },
          config.configFile ? `File: ${config.configFile}` : "No config file",
        ),
      ],
      sub: "Saved values apply to the running dispatcher without a restart, and override env and the config file.",
    }),
    form,
    card("Set in env or the config file", [
      h(
        "p",
        { class: "muted" },
        "Identity, paths, the status server and secrets need a restart to change, so they're read-only here.",
      ),
      table(
        ["Key", "Env var", "Value", "Source"],
        config.readOnly.map((item) =>
          h(
            "tr",
            {},
            h("td", { class: "mono" }, item.key),
            h("td", { class: "mono muted" }, item.env),
            h(
              "td",
              { class: "mono wrap" },
              item.secret
                ? item.value === null
                  ? "unset"
                  : "set (hidden)"
                : item.value === null
                  ? h("span", { class: "muted" }, "unset")
                  : Array.isArray(item.value)
                    ? item.value.join(", ")
                    : String(item.value),
            ),
            h("td", {}, sourceBadge(item.source)),
          ),
        ),
      ),
    ]),
  ];
}
