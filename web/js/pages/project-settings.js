// One project's settings: Bugsink triage, deploy follow-through, production
// API and routing, each field with its value and source, plus the repo's check
// contract to read. Only edited fields are sent, so the rest stay with the
// config file.

import { fill, h } from "../dom.js";
import { api, giteaLink, giteaRepoUrl, hooks, session, toast, write } from "../api.js";
import { fieldRow } from "../fields.js";
import { when } from "../format.js";
import { card, empty, pageHead, skeleton, table } from "../ui.js";
import { projectTabs } from "./project.js";

const SECTIONS = {
  deploy: {
    title: "Deploy follow-through",
    help: "With any of these set, an issue is done once its change is live and healthy, not when its PR merges.",
  },
  prodApi: {
    title: "Production API",
    help: "A read-only API Claude may use to check production state. Needs a base URL and a token with no write scope.",
  },
  routing: {
    title: "Routing",
    help: "Model, effort and turn limit for this repo's runs. Labels on an issue still win.",
  },
};

const rerender = () => hooks.rerender();

export async function projectSettingsPage({ parts }) {
  const repo = `${parts[1]}/${parts[2]}`;
  const head = pageHead(repo, {
    back: { href: "#/projects", label: "Projects" },
    extra: [giteaLink(giteaRepoUrl(repo))],
    actions: [projectTabs(repo, "settings")],
    sub: "Saved settings apply to the running dispatcher without a restart, and override the config file field by field.",
  });
  if (session && !session.configEditable) {
    return [head, empty("Config isn't available from this server.")];
  }
  const project = await api(`/api/projects/${repo}/settings`);

  /** Edits by dotted path (`deploy.timeoutMin`, `triage.5.ignorePatterns`). */
  const edits = new Map();
  const resets = new Set();
  const problems = new Map();

  const status = h("span", { class: "muted" });
  const errors = h("p", { class: "error", hidden: true });
  const save = h("button", { type: "submit", class: "primary", disabled: true }, "Save & apply");
  const discard = h(
    "button",
    { type: "button", class: "ghost", disabled: true, onclick: rerender },
    "Discard",
  );
  const update = () => {
    const dirty = edits.size + resets.size + problems.size > 0;
    save.disabled = !dirty || problems.size > 0;
    discard.disabled = !dirty;
    status.textContent = dirty ? "Unsaved changes." : "Nothing changed.";
    errors.textContent = [...problems.values()].join(". ");
    errors.hidden = problems.size === 0;
  };

  const send = async (body) => {
    const result = await write("Saved", `/api/projects/${repo}/settings`, { method: "PUT", body });
    if (!result.changed.length) toast("Saved; nothing changed");
    rerender();
  };

  const fieldFor = (path, spec) => {
    const key = `${path}.${spec.field}`;
    const fallback = Array.isArray(spec.fallback) ? spec.fallback.join(", ") : spec.fallback;
    const original = JSON.stringify(spec.value);
    const el = fieldRow({
      entry: {
        ...spec,
        key,
        nullable: true,
        placeholder: fallback === null || fallback === "" ? "(unset)" : `${fallback} (default)`,
      },
      value: spec.value,
      onChange: (value) => {
        problems.delete(key);
        resets.delete(key);
        const same =
          JSON.stringify(value) === original ||
          (Array.isArray(value) && value.length === 0 && spec.value === null);
        if (same) edits.delete(key);
        else edits.set(key, value);
        el.classList.toggle("changed", !same);
        update();
      },
      onError: (message) => {
        problems.set(key, message);
        update();
      },
      resetTitle: "Remove what was set here and use the config file or default",
      onReset: spec.own
        ? () => {
            edits.delete(key);
            problems.delete(key);
            resets.add(key);
            el.classList.add("changed");
            update();
          }
        : undefined,
    });
    return el;
  };

  /** Turn a section off for this repo, or hand it back to the config file. */
  const sectionAction = (path, section) => {
    const button = (text, title, body) =>
      h(
        "button",
        {
          type: "button",
          class: "ghost",
          title,
          onclick: async (event) => {
            const el = event.currentTarget;
            el.disabled = true;
            // The error was already shown as a toast.
            await send(body).catch(() => (el.disabled = false));
          },
        },
        text,
      );
    if (section.off) {
      return button("Use config file", "Stop overriding the config file here", { reset: [path] });
    }
    if (section.inherited) {
      return button("Turn off", "Ignore the config file's settings for this repo", {
        set: { [path]: null },
      });
    }
    return section.enabled
      ? button("Clear", "Remove everything set here", { reset: [path] })
      : null;
  };

  const sectionCard = ([name, { title, help }]) => {
    const section = project.sections[name];
    return card(
      title,
      [
        h("p", { class: "muted" }, section.off ? "Turned off for this repo." : help),
        section.off ? null : section.fields.map((spec) => fieldFor(name, spec)),
        name === "prodApi" && project.secrets && !section.off
          ? tokenField(repo, project.secrets, section.enabled)
          : null,
      ],
      { action: sectionAction(name, section) },
    );
  };

  const triage = card(
    "Bugsink",
    project.triage.length
      ? project.triage.map((entry) => [
          h("h3", { class: "sub-head" }, `Project ${entry.id}`),
          entry.fields.map((spec) => fieldFor(`triage.${entry.id}`, spec)),
        ])
      : empty("No Bugsink project sends alerts here.", "Map one on the Projects page."),
  );

  const form = h(
    "form",
    {
      onsubmit: async (event) => {
        event.preventDefault();
        save.disabled = true;
        const set = {};
        for (const [key, value] of edits) {
          const path = key.split(".");
          let node = set;
          for (const part of path.slice(0, -1)) node = node[part] ??= {};
          node[path.at(-1)] = value;
        }
        try {
          await send({ set, reset: [...resets] });
        } catch (error) {
          update();
          errors.textContent = error.message;
          errors.hidden = false;
        }
      },
    },
    triage,
    Object.entries(SECTIONS).map(sectionCard),
    h("div", { class: "savebar" }, h("div", { class: "grow" }, status, errors), discard, save),
  );
  update();

  const checks = h("div", {}, skeleton(2));
  void loadChecks(repo, checks);
  return [head, form, h("div", { class: "setup" }, card("Checks", checks))];
}

/**
 * The production API token: set or cleared on its own, apart from the form, and
 * never shown. The server only says whether there is one.
 */
function tokenField(repo, initial, hasUrl) {
  const path = `/api/projects/${repo}/secrets/prodApiToken`;
  const control = h("div", { class: "control" });
  const note = h("span", { class: "help" });
  let secrets = initial;

  const send = async (label, options) => {
    try {
      secrets = await write(label, path, options);
      render();
    } catch {
      /* Already shown as a toast; keep what was typed. */
    }
  };
  const button = (text, onclick, attrs = {}) =>
    h("button", { type: "button", onclick, ...attrs }, text);

  const edit = () => {
    const input = h("input", {
      type: "password",
      autocomplete: "off",
      "aria-label": "Production API token",
      placeholder: "Paste the token",
      // Enter would otherwise submit the settings form around it.
      onkeydown: (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        void save();
      },
    });
    const save = () => send("Token saved", { method: "PUT", body: { value: input.value.trim() } });
    fill(control, input, button("Save token", save), button("Cancel", render, { class: "ghost" }));
    input.focus();
  };

  function render() {
    const { set, updatedAt, problem } = secrets.prodApiToken;
    const blocked = secrets.reason ?? (hasUrl ? null : "save a base URL first");
    note.textContent = [
      "Stored encrypted and never shown again. Give it no write scope.",
      problem ? `Not in use: ${problem}.` : blocked ? `Unavailable: ${blocked}.` : "",
    ].join(" ");
    fill(
      control,
      h("span", { class: `pill ${set && problem ? "warn" : ""}` }, set ? "set" : "not set"),
      set ? h("span", { class: "muted" }, `changed ${when(updatedAt)}`) : null,
      button(set ? "Replace" : "Set token", edit, { disabled: blocked !== null }),
      set
        ? button("Clear", () => send("Token cleared", { method: "DELETE" }), { class: "ghost" })
        : null,
    );
  }
  render();

  return h(
    "div",
    { class: "field" },
    h("div", { class: "meta" }, h("span", { class: "key plain" }, "Token"), note),
    control,
  );
}

async function loadChecks(repo, body) {
  const file = h("code", {}, ".dispatcher/checks.yml");
  let result;
  try {
    result = await api(`/api/projects/${repo}/checks`);
  } catch (error) {
    fill(body, h("p", { class: "error" }, error.message));
    return;
  }
  if (result.kind === "none") {
    fill(body, h("p", { class: "muted" }, "This repo has no ", file, "; see docs/checks.md."));
    return;
  }
  if (result.kind === "invalid") {
    fill(body, h("p", {}, file, " isn't valid:"), h("p", { class: "error" }, result.error));
    return;
  }
  const tools = Object.entries(result.toolchain).map(([tool, version]) => `${tool} ${version}`);
  fill(
    body,
    h("p", { class: "muted" }, "Read from ", file, " on the default branch; see docs/checks.md."),
    table(
      ["Step", "Command", "Timeout"],
      result.steps.map((step) =>
        h(
          "tr",
          {},
          h("td", {}, step.name),
          h("td", { class: "mono wrap" }, step.run),
          h("td", {}, `${step.timeoutMin} min`),
        ),
      ),
    ),
    tools.length ? h("p", { class: "muted" }, `Tools: ${tools.join(", ")}`) : null,
    result.services.length
      ? h("p", { class: "muted" }, `Services: ${result.services.join(", ")}`)
      : null,
  );
}
