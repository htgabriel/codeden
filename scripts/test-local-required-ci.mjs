import assert from "node:assert/strict";
import test from "node:test";
import { readRequiredCiBlocker } from "../apps/server/src/services/github/required-ci.ts";

const repo = { owner: "example-org", repo: "example-app" };
const head = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const name = "App lint and tests";
const planError = Object.assign(
  new Error("Upgrade to GitHub Pro or make this repository public to enable this feature."),
  { status: 403 },
);
const checks = [
  { id: 42, name, app: { id: 15368 }, head_sha: head, status: "completed", conclusion: "success" },
];
process.env.CODEDEN_LOCAL_REQUIRED_CI = JSON.stringify({
  repository: "example-org/example-app",
  branch: "main",
  name,
  appId: 15368,
});
function client({ error = planError, runs = checks, branch = "main", rules, classic = null } = {}) {
  const listForRef = Symbol(),
    listCommitStatusesForRef = Symbol();
  const gh = {
    rest: { checks: { listForRef }, repos: { listCommitStatusesForRef } },
    paginate: async (key, params) => {
      if (typeof key === "string") {
        if (rules) return rules;
        throw error;
      }
      assert.equal(params.ref, head);
      return key === listForRef ? runs : [];
    },
  };
  return {
    graphql: async () => ({
      repository: {
        pullRequest: {
          headRefOid: head,
          state: "OPEN",
          isDraft: false,
          baseRefName: branch,
          baseRef: { branchProtectionRule: classic, refUpdateRule: null },
        },
      },
    }),
    run: async (fn) => fn(gh),
  };
}
const read = (instance, project = repo) => readRequiredCiBlocker(instance, project, 392, head);
test("accepts exactly the configured successful check when GitHub explicitly says rules are unavailable on Free", async () => {
  assert.equal(await read(client()), null);
});
test("rejects missing, failed, skipped, pending, wrong-source and wrong-commit checks on an opted-in branch", async () => {
  for (const runs of [
    [],
    ...[
      { name: "optional" },
      { conclusion: "failure" },
      { conclusion: "skipped" },
      { status: "in_progress" },
      { app: { id: 999 } },
      { head_sha: "b".repeat(40) },
    ].map((patch) => [{ ...checks[0], ...patch }]),
  ]) {
    assert.match(await read(client({ runs })), /Required GitHub CI has not succeeded/);
  }
});
test("an unrelated permission error or different repo or branch still blocks", async () => {
  await assert.rejects(
    read(client({ error: Object.assign(new Error("Resource not accessible"), { status: 403 }) })),
  );
  await assert.rejects(read(client(), { ...repo, repo: "other" }));
  await assert.rejects(read(client({ branch: "dev" })));
});
test("keeps enforcing remote rules when available, plus the local required check", async () => {
  assert.match(await read(client({ rules: [], runs: [] })), /not reported/);
  assert.match(
    await read(
      client({
        rules: [
          {
            type: "required_status_checks",
            parameters: { required_status_checks: [{ context: "Required elsewhere" }] },
          },
        ],
      }),
    ),
    /Required elsewhere/,
  );
});
test("keeps enforcing classic protection when the rules endpoint is unavailable", async () => {
  const classic = {
    requiresStatusChecks: true,
    requiredStatusCheckContexts: ["Legacy CI"],
    requiredStatusChecks: [{ context: "Legacy CI", app: null }],
  };
  assert.match(await read(client({ classic })), /Legacy CI/);
});
test("uses the exact GitHub response message even when Octokit adds a documentation URL", async () => {
  const error = Object.assign(
    new Error(`${planError.message} - https://docs.github.com/rest/repos/rules`),
    {
      status: 403,
      response: { data: { message: planError.message } },
    },
  );
  assert.equal(await read(client({ error })), null);
});
