// Project setup, under the cards on the Projects page: every repo the bot's
// token can see with a Watch toggle, and which repo each Bugsink project's
// alerts go to. Loads after the page, since Gitea or Bugsink may be slow.

import { fill, h } from "../dom.js";
import { api, giteaLink, giteaRepoUrl, hooks, write } from "../api.js";
import { plural } from "../format.js";
import { card, empty, skeleton, sourceBadge, table } from "../ui.js";

const KEY_NAMES = { repos: "REPOS", orgs: "ORGS" };

/** Why a pinned toggle can't be changed here. */
function pinnedNote(row) {
  const name = KEY_NAMES[row.key] ?? row.key;
  if (row.source === "dashboard") return `Watched through ${row.key} on the Config page`;
  return `Set by ${row.source} (${row.source === "file" ? row.key : name})`;
}

/** A card body that loads itself, with its own error and retry. */
function loader(load, render) {
  const body = h("div", {}, skeleton(3));
  const run = async (refresh) => {
    try {
      render(body, await load(refresh));
    } catch (error) {
      fill(
        body,
        h("p", { class: "error" }, error.message),
        h(
          "button",
          {
            type: "button",
            onclick: () => {
              fill(body, skeleton(3));
              void run(true);
            },
          },
          "Try again",
        ),
      );
    }
  };
  return { body, run };
}

const refreshButton = (run) =>
  h(
    "button",
    {
      type: "button",
      class: "ghost",
      title: "Look again now; lists are kept for five minutes",
      onclick: async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        await run(true);
        button.disabled = false;
      },
    },
    "Refresh",
  );

export function projectSetup() {
  /** Repo rows as last loaded, shared with the Bugsink dropdowns. */
  let repos = [];
  let bugsink = null;
  let filter = "";
  const repoRows = h("div", {});
  const count = h("span", { class: "muted" });

  const toggle = (row) => {
    const note = h("span", { class: "muted" });
    const describe = () => {
      note.textContent = row.pinned
        ? pinnedNote(row)
        : !row.watched && row.holding !== null
          ? `#${row.holding} is no longer followed`
          : (row.reason ?? "");
    };
    describe();
    const input = h("input", {
      type: "checkbox",
      role: "switch",
      checked: row.watched,
      // A repo that can't be worked on can still be switched off.
      disabled: row.pinned || (!row.watched && row.reason !== null),
      "aria-label": `Watch ${row.repo}`,
      onchange: async () => {
        const watched = input.checked;
        input.disabled = true;
        try {
          const result = await write(
            watched ? `Watching ${row.repo}` : `Stopped watching ${row.repo}`,
            `/api/projects/${row.repo}/watch`,
            { method: "PUT", body: { watched } },
          );
          const { source, pinned, key } = result;
          Object.assign(row, { watched: result.watched, source, pinned, key });
          renderCount();
          renderBugsink();
          hooks.refresh();
        } catch {
          /* Already shown as a toast. */
        }
        input.checked = row.watched;
        input.disabled = !row.watched && row.reason !== null;
        describe();
      },
    });
    return h(
      "tr",
      {},
      h("td", {}, input),
      h(
        "td",
        {},
        h("a", { href: `#/projects/${row.repo}` }, row.repo),
        " ",
        giteaLink(giteaRepoUrl(row.repo)),
      ),
      h("td", {}, note),
      h("td", {}, row.pinned ? sourceBadge(row.source) : null),
    );
  };

  const renderCount = () => {
    count.textContent = `${repos.filter((r) => r.watched).length} of ${plural(repos.length, "repo")} watched`;
  };

  const renderRepos = () => {
    const shown = repos.filter((r) => r.repo.toLowerCase().includes(filter));
    fill(
      repoRows,
      table(["Watch", "Repo", "Note", "Source"], shown.map(toggle), empty("No repo matches.")),
    );
    renderCount();
  };

  const repoLoader = loader(
    async (refresh) => (await api(`/api/discovery/repos${refresh ? "?refresh=1" : ""}`)).repos,
    (body, loaded) => {
      repos = loaded;
      renderRepos();
      renderBugsink();
      fill(
        body,
        repos.length
          ? [
              h(
                "div",
                { class: "filters" },
                h("input", {
                  type: "search",
                  placeholder: "Filter repos",
                  "aria-label": "Filter repos",
                  value: filter,
                  oninput: (event) => {
                    filter = event.target.value.trim().toLowerCase();
                    renderRepos();
                  },
                }),
                count,
              ),
              repoRows,
            ]
          : empty("The bot's token can't see any repos.", "Add the bot to a repo in Gitea."),
      );
    },
  );

  const mappingRow = (project) => {
    const mapping = project.mapping;
    const watched = repos.filter((r) => r.watched).map((r) => r.repo);
    const options = [...new Set([...(mapping ? [mapping.repo] : []), ...watched])].sort();
    const select = h(
      "select",
      {
        "aria-label": `Repo for ${project.name ?? `project ${project.id}`}`,
        disabled: mapping?.pinned ?? false,
        onchange: async () => {
          select.disabled = true;
          const repo = select.value === "" ? null : select.value;
          try {
            const result = await write(
              repo === null ? "Unmapped" : `Alerts now go to ${repo}`,
              `/api/bugsink/projects/${project.id}`,
              { method: "PUT", body: { repo } },
            );
            project.mapping = result.mapping;
          } catch {
            /* Already shown as a toast. */
          }
          renderBugsink();
        },
      },
      h("option", { value: "" }, "not mapped"),
      options.map((repo) => h("option", { value: repo, selected: mapping?.repo === repo }, repo)),
    );
    return h(
      "tr",
      {},
      h("td", {}, project.name ?? h("span", { class: "muted" }, "not visible to the token")),
      h("td", { class: "mono muted" }, String(project.id)),
      h("td", {}, select),
      h("td", {}, mapping ? sourceBadge(mapping.source) : null),
    );
  };

  const bugsinkRows = h("div", {});
  function renderBugsink() {
    if (bugsink === null) return;
    fill(
      bugsinkRows,
      bugsink.configured
        ? table(
            ["Project", "ID", "Alerts go to", "Source"],
            bugsink.projects.map(mappingRow),
            empty("The Bugsink token can't see any projects."),
          )
        : empty("Bugsink isn't connected.", "Set BUGSINK_URL and BUGSINK_API_TOKEN."),
    );
  }

  const bugsinkLoader = loader(
    (refresh) => api(`/api/discovery/bugsink${refresh ? "?refresh=1" : ""}`),
    (body, loaded) => {
      bugsink = loaded;
      renderBugsink();
      fill(body, bugsinkRows);
    },
  );

  void repoLoader.run(false);
  void bugsinkLoader.run(false);

  return h(
    "div",
    { class: "setup" },
    card("All repositories", repoLoader.body, { action: refreshButton(repoLoader.run) }),
    card("Bugsink projects", bugsinkLoader.body, { action: refreshButton(bugsinkLoader.run) }),
  );
}
