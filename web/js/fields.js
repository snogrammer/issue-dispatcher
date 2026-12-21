// Editable config fields, shared by the Config page and each project's
// settings: a label with its value's source, the control, and Reset.

import { h } from "./dom.js";
import { sourceBadge } from "./ui.js";

/** Display form of a value for an input. */
function formValue(entry, value) {
  if (value === null || value === undefined) return "";
  if (entry.type === "list") return value.join(", ");
  if (entry.type === "lines") return value.join("\n");
  if (entry.type === "json") return JSON.stringify(value, null, 2);
  return String(value);
}

/** Parse an input's text back into a value; throws with a message on bad input. */
function parseValue(entry, raw) {
  const name = entry.label ?? entry.key;
  const text = typeof raw === "string" ? raw.trim() : raw;
  const items = (separator) =>
    text
      .split(separator)
      .map((part) => part.trim())
      .filter(Boolean);
  switch (entry.type) {
    case "bool":
      return Boolean(raw);
    case "int":
    case "number": {
      if (text === "") {
        if (entry.nullable) return null;
        throw new Error(`${name} needs a value`);
      }
      const n = Number(text);
      if (!Number.isFinite(n) || (entry.type === "int" && !Number.isInteger(n)))
        throw new Error(`${name} must be ${entry.type === "int" ? "a whole number" : "a number"}`);
      return n;
    }
    case "enum":
      return text === "" ? null : text;
    case "string":
      return text === "" ? null : text;
    case "list":
      return items(",");
    case "lines":
      return items("\n");
    case "json":
      try {
        return JSON.parse(text);
      } catch (error) {
        throw new Error(`${name}: invalid JSON (${error.message})`, { cause: error });
      }
  }
  return text;
}

function control(entry, value, onRaw) {
  const label = entry.key;
  const placeholder = entry.placeholder ?? (entry.nullable ? "(unset)" : "");
  switch (entry.type) {
    case "bool":
      return h("input", {
        type: "checkbox",
        checked: Boolean(value),
        onchange: (e) => onRaw(e.target.checked),
        "aria-label": label,
      });
    case "enum":
      return h(
        "select",
        { onchange: (e) => onRaw(e.target.value), "aria-label": label },
        entry.nullable ? h("option", { value: "" }, entry.placeholder ?? "(unset)") : null,
        entry.options.map((o) => h("option", { value: o, selected: value === o }, o)),
      );
    case "json":
    case "lines": {
      const area = h("textarea", {
        class: entry.type === "lines" ? "short" : "",
        oninput: (e) => onRaw(e.target.value),
        "aria-label": label,
        placeholder,
        value: formValue(entry, value),
      });
      area.spellcheck = false;
      return area;
    }
    default: {
      const numeric = entry.type === "int" || entry.type === "number";
      return h("input", {
        type: numeric ? "number" : "text",
        ...(numeric
          ? { step: entry.type === "number" ? "any" : "1", min: entry.min, max: entry.max }
          : {}),
        placeholder,
        value: formValue(entry, value),
        oninput: (e) => onRaw(e.target.value),
        "aria-label": label,
      });
    }
  }
}

/**
 * One field. `onChange(value)` gets each valid value, `onError(message)` each
 * invalid one. With `onReset`, a Reset button hands the value back to the
 * layers below when the form is saved.
 */
export function fieldRow({ entry, value, onChange, onError, onReset, resetTitle }) {
  const onRaw = (raw) => {
    let parsed;
    try {
      parsed = parseValue(entry, raw);
    } catch (error) {
      onError(error.message);
      return;
    }
    onChange(parsed);
  };
  const reset = onReset
    ? h(
        "button",
        {
          type: "button",
          class: "ghost",
          title: resetTitle,
          onclick: () => {
            onReset();
            reset.disabled = true;
            reset.textContent = "Reset on save";
          },
        },
        "Reset",
      )
    : null;
  return h(
    "div",
    { class: "field" },
    h(
      "div",
      { class: "meta" },
      h(
        "div",
        { class: "row" },
        h("span", { class: entry.label ? "key plain" : "key" }, entry.label ?? entry.key),
        sourceBadge(entry.source),
      ),
      h(
        "span",
        { class: "help" },
        entry.help,
        entry.env ? [" · ", h("code", {}, entry.env)] : null,
      ),
    ),
    h("div", { class: "control" }, control(entry, value, onRaw), reset),
  );
}
