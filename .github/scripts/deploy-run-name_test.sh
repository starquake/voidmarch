#!/usr/bin/env bash
# deploy-run-name_test.sh: works out deploy.yml's run-name for each way a
# Deploy run starts, and checks that it names what the run deploys (#668).
# GitHub's expressions read almost like JavaScript, so node evaluates it.
set -uo pipefail

workflow="$(cd "$(dirname "$0")/../workflows" && pwd)/deploy.yml"

node - "$workflow" <<'JS'
const yaml = require("fs").readFileSync(process.argv[2], "utf8");
const block = /^run-name: >-\n((?: +.*\n)+)/m.exec(yaml)?.[1].trim();
const expression = /^\$\{\{([^]*)\}\}$/.exec(block ?? "")?.[1];
if (expression === undefined) {
  console.error("FAIL: deploy.yml has no run-name that is one expression in a >- block");
  process.exit(1);
}

// A missing field is null on GitHub, and text compares without its case.
const code = expression
  .replace(/\b(?:github|inputs)(?:\.\w+)+/g, (path) => `get("${path}")`)
  .replaceAll("==", "===")
  .replaceAll("!=", "!==");
const lower = (s) => String(s ?? "").toLowerCase();
const run = new Function("get", "format", "startsWith", "contains", `return (${code});`);
const name = (context) =>
  run(
    (path) => path.split(".").reduce((at, key) => at?.[key], context) ?? null,
    (text, ...args) => text.replace(/\{(\d)\}/g, (_, i) => args[i]),
    (s, prefix) => lower(s).startsWith(lower(prefix)),
    (s, part) => lower(s).includes(lower(part)),
  );

let failed = false;
const expect = (want, what, context) => {
  const got = name(context);
  if (got !== want) {
    console.error(`FAIL: ${what}: run-name '${got}', want '${want}'`);
    failed = true;
  }
};

const repository = "starquake/voidmarch";
const afterCI = (head_branch, over = {}) => ({
  github: {
    event_name: "workflow_run",
    repository,
    repository_owner: "starquake",
    ref_name: "main",
    event: {
      workflow_run: {
        head_branch,
        event: "push",
        conclusion: "success",
        head_repository: { full_name: repository },
        triggering_actor: { login: "starquake" },
        ...over,
      },
    },
  },
});
const byHand = (environment, ref_name = "main") => ({
  github: { event_name: "workflow_dispatch", repository, ref_name, event: {} },
  inputs: { environment },
});
const pullRequest = (action) => ({
  github: {
    event_name: "pull_request_target",
    repository,
    ref_name: "main",
    event: { action, pull_request: { number: 534, title: "production: v9.9.9", head: { ref: "v9.9.9" } } },
  },
});
const nothing = "nothing to deploy";
const fork = { head_repository: { full_name: "someone/voidmarch" } };

expect("production: v1.2.0", "a release tag", afterCI("v1.2.0"));
expect("staging: v1.2.0-rc.1", "a release candidate tag", afterCI("v1.2.0-rc.1"));
expect("staging: v1.2.0-rc.1", "a release candidate's CI started by hand", afterCI("v1.2.0-rc.1", { event: "workflow_dispatch" }));
expect("development and test: main", "a merge", afterCI("main"));
expect("development and test: main", "main's CI started by hand", afterCI("main", { event: "workflow_dispatch" }));

// As the jobs' conditions: these deploy nothing, so they don't name a tag.
expect(nothing, "a release tag whose CI failed", afterCI("v1.2.0", { conclusion: "failure" }));
expect(nothing, "a merge whose CI was cancelled", afterCI("main", { conclusion: "cancelled" }));
expect(nothing, "a release tag's CI started by hand", afterCI("v1.2.0", { event: "workflow_dispatch" }));
expect(nothing, "a release tag's CI run again by the bot", afterCI("v1.2.0", { triggering_actor: { login: "starquake-bot" } }));
expect(nothing, "the daily run", afterCI("main", { event: "schedule" }));
expect(nothing, "a pull request's CI", afterCI("668-deploy-weak-spots", { event: "pull_request" }));
expect(nothing, "CI by hand on another branch", afterCI("668-deploy-weak-spots", { event: "workflow_dispatch" }));
// A fork names its branches itself.
expect(nothing, "a fork's branch named like a tag", afterCI("v9.9.9", { event: "pull_request", ...fork }));
expect(nothing, "a fork's push", afterCI("v9.9.9", fork));

expect("production: latest", "production by hand", byHand("production"));
expect("development: main", "development by hand", byHand("development"));
expect("test: main", "test by hand", byHand("test"));
expect("test: some-branch", "test by hand on another branch", byHand("test", "some-branch"));

// Only the number: the title and the branch are the author's text.
for (const action of ["opened", "ready_for_review", "synchronize", "reopened"]) {
  expect("preview: PR 534", `a pull request ${action}`, pullRequest(action));
}
expect("preview: remove PR 534", "a pull request closed", pullRequest("closed"));

if (failed) process.exit(1);
console.log("deploy.yml's run-name: ok");
JS
