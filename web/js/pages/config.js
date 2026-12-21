// Config: every runtime setting with its value and source, editable; the
// env/file-only settings listed below. Saves apply without a restart.

import { h } from "../dom.js";
import { api, hooks, toast, write, session } from "../api.js";
import { card, empty, pageHead, sourceBadge, table } from "../ui.js";

const route = () => hooks.rerender();

/** Display form of a value for an input. */
function formValue(entry, value) {
  if (value === null || value === undefined) return "";
  if (entry.type === "list") return value.join(", ");
  if (entry.type === "json") return JSON.stringify(value, null, 2);
  return String(value);
}

/** Parse an input's text back into a value; throws with a message on bad input. */
function parseValue(entry, raw) {
  const text = typeof raw === "string" ? raw.trim() : raw;
  switch (entry.type) {
    case "bool":
      return Boolean(raw);
    case "int":
    case "number": {
      if (text === "") {
        if (entry.nullable) return null;
        throw new Error(`${entry.key} needs a value`);
      }
      const n = Number(text);
      if (!Number.isFinite(n) || (entry.type === "int" && !Number.isInteger(n)))
        throw new Error(
          `${entry.key} must be ${entry.type === "int" ? "a whole number" : "a number"}`,
        );
      return n;
    }
    case "enum":
      return text === "" ? null : text;
    case "list":
      return text === ""
        ? []
        : text
            .split(",")
            .map((part) => part.trim())
            .filter(Boolean);
    case "json":
      try {
        return JSON.parse(text);
      } catch (error) {
        throw new Error(`${entry.key}: invalid JSON (${error.message})`, { cause: error });
      }
  }
  return text;
}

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
    const value = overridden ? overrides[entry.key] : entry.value;
    const onInput = (raw) => {
      try {
        overrides[entry.key] = parseValue(entry, raw);
        errors.hidden = true;
      } catch (error) {
        errors.textContent = error.message;
        errors.hidden = false;
      }
      dirty();
    };
    let control;
    if (entry.type === "bool") {
      control = h("input", {
        type: "checkbox",
        checked: Boolean(value),
        onchange: (e) => onInput(e.target.checked),
        "aria-label": entry.key,
      });
    } else if (entry.type === "enum") {
      control = h(
        "select",
        { onchange: (e) => onInput(e.target.value), "aria-label": entry.key },
        entry.nullable ? h("option", { value: "" }, "(unset)") : null,
        entry.options.map((o) => h("option", { value: o, selected: value === o }, o)),
      );
    } else if (entry.type === "json") {
      control = h("textarea", {
        oninput: (e) => onInput(e.target.value),
        "aria-label": entry.key,
        value: formValue(entry, value),
      });
      control.spellcheck = false;
    } else {
      control = h("input", {
        type: entry.type === "list" ? "text" : "number",
        step: entry.type === "number" ? "any" : "1",
        min: entry.min,
        max: entry.max,
        placeholder: entry.nullable ? "(unset)" : "",
        value: formValue(entry, value),
        oninput: (e) => onInput(e.target.value),
        "aria-label": entry.key,
      });
    }
    const reset = overridden
      ? h(
          "button",
          {
            type: "button",
            class: "ghost",
            title: "Remove the dashboard override and use env/file/default",
            onclick: () => {
              Reflect.deleteProperty(overrides, entry.key);
              dirty();
              reset.disabled = true;
              reset.textContent = "Reset on save";
            },
          },
          "Reset",
        )
      : null;
    const el = h(
      "div",
      { class: "field" },
      h(
        "div",
        { class: "meta" },
        h(
          "div",
          { class: "row" },
          h("span", { class: "key" }, entry.key),
          sourceBadge(entry.source),
        ),
        h(
          "span",
          { class: "help" },
          entry.help,
          entry.env ? [" · ", h("code", {}, entry.env)] : null,
        ),
      ),
      h("div", { class: "control" }, control, reset),
    );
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
