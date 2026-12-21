import { describe, expect, it } from "vitest";

import { inAppFiles } from "./client.js";
import { candidatePaths, checkStale } from "./stale.js";

describe("candidatePaths", () => {
  it("turns deployment paths into repo-relative suffixes, longest first", () => {
    expect(candidatePaths("/app/server.mjs")).toEqual(["app/server.mjs", "server.mjs"]);
    expect(candidatePaths("webpack:///./src/a.ts?abc")).toEqual(["src/a.ts", "a.ts"]);
    expect(candidatePaths("/usr/src/app/pkg/mod/views.py")).toEqual([
      "src/app/pkg/mod/views.py",
      "app/pkg/mod/views.py",
      "pkg/mod/views.py",
      "mod/views.py",
      "views.py",
    ]);
  });
});

describe("checkStale", () => {
  it("is stale only when no frame's file exists", async () => {
    const none = await checkStale(["/app/a.ts", "/app/b.ts"], () => Promise.resolve(false));
    expect(none.stale).toBe(true);
    expect(none.checked.map((c) => c.file)).toEqual(["/app/a.ts", "/app/b.ts"]);

    const some = await checkStale(["/app/a.ts", "/app/lib/b.ts"], (path) =>
      Promise.resolve(path === "lib/b.ts"),
    );
    expect(some).toMatchObject({ stale: false });
    expect(some.checked.at(-1)).toEqual({ file: "/app/lib/b.ts", found: "lib/b.ts" });

    expect((await checkStale([], () => Promise.resolve(false))).stale).toBe(false);
  });
});

describe("inAppFiles", () => {
  it("lists in-app frame files, innermost first, skipping libraries", () => {
    const data = {
      exception: {
        values: [
          {
            stacktrace: {
              frames: [
                { filename: "node:internal/process/task_queues", in_app: false },
                { filename: "/app/server.mjs", in_app: true },
                { filename: "/app/node_modules/x/index.js", in_app: true },
                { filename: "/app/lib/db.mjs", in_app: true },
                { filename: "/app/server.mjs", in_app: true },
              ],
            },
          },
        ],
      },
    };
    expect(inAppFiles(data)).toEqual(["/app/server.mjs", "/app/lib/db.mjs"]);
    expect(inAppFiles(undefined)).toEqual([]);
    expect(
      inAppFiles({
        exception: [{ stacktrace: { frames: [{ abs_path: "/a.py", in_app: true }] } }],
      }),
    ).toEqual(["/a.py"]);
  });
});
