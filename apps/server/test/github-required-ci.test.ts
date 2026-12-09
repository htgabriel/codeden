import { expect, it, vi } from "vitest";
import type { GithubClient } from "../src/services/github/client";
import { type CheckObservation, requiredCiBlocker } from "../src/services/github/required-ci";

const head = "a".repeat(40);
const required = [{ name: "Quality gates", appId: 123 }];
const check = (result: string, extra: Partial<CheckObservation> = {}): CheckObservation => ({
  name: "Quality gates",
  appId: 123,
  kind: "check",
  id: 3,
  head,
  result,
  ...extra,
});

it("does not confuse optional skipped and neutral jobs with a successful required job", () => {
  const optional = [check("skipped", { name: "Docs" }), check("neutral", { name: "Preview" })];
  expect(requiredCiBlocker(required, head, [...optional, check("success")])).toBeNull();
  for (const result of ["skipped", "neutral", "pending", "failure"]) {
    expect(requiredCiBlocker(required, head, [...optional, check(result)])).toContain(
      "Quality gates",
    );
  }
  expect(requiredCiBlocker(required, head, optional)).toContain("Quality gates");
});

it("requires the exact SHA and integration, and reads the latest execution for the same source", () => {
  expect(
    requiredCiBlocker(required, head, [check("success", { head: "b".repeat(40) })]),
  ).not.toBeNull();
  expect(requiredCiBlocker(required, head, [check("success", { appId: 42 })])).not.toBeNull();
  expect(
    requiredCiBlocker(required, head, [check("skipped", { id: 2 }), check("success")]),
  ).toBeNull();
  expect(
    requiredCiBlocker(required, head, [check("success", { id: 2 }), check("neutral")]),
  ).not.toBeNull();
  expect(
    requiredCiBlocker([{ name: "Quality gates", appId: null }], head, [
      check("success"),
      check("failure", { kind: "status", appId: null }),
    ]),
  ).not.toBeNull();
});

it("does not reuse an approval from an older head or a different reviewer", async () => {
  const { latestFormalApproval } = await import("../src/services/github/current-formal-approval");
  const approval = { user: { login: "reviewer" }, commit_id: head, state: "APPROVED" };
  expect(latestFormalApproval([approval], "reviewer", "b".repeat(40))).toBe(false);
  expect(latestFormalApproval([approval], "other", head)).toBe(false);
  expect(latestFormalApproval([approval], "reviewer", head)).toBe(true);
  expect(
    latestFormalApproval([approval, { ...approval, state: "CHANGES_REQUESTED" }], "reviewer", head),
  ).toBe(false);
  expect(
    latestFormalApproval([approval, { ...approval, state: "DISMISSED" }], "reviewer", head),
  ).toBe(false);
});

it("unions active status rules and legacy names and rejects unreadable configurations", async () => {
  const { branchRequiredChecks } = await import("../src/services/github/required-ci");
  const rules = [
    {
      type: "required_status_checks",
      parameters: {
        required_status_checks: [{ context: "Quality gates", integration_id: 123 }],
      },
    },
  ];
  expect(
    branchRequiredChecks(rules, {
      requiresStatusChecks: true,
      requiredStatusCheckContexts: ["Legacy CI"],
      requiredStatusChecks: [{ context: "Legacy CI", app: null }],
    }),
  ).toEqual([...required, { name: "Legacy CI", appId: null }]);
  expect(() => branchRequiredChecks([{ type: "required_status_checks" }], null)).toThrow();
  expect(() => branchRequiredChecks([{ type: "workflows" }], null)).toThrow();
});

it("reads authoritative branch rules and pins both CI APIs to the same PR head", async () => {
  const { readRequiredCiBlocker } = await import("../src/services/github/required-ci");
  const checksApi = vi.fn();
  const statusesApi = vi.fn();
  const gd = {
    owner: "acme",
    repo: "app",
  };
  const gh = {
    rest: { checks: { listForRef: checksApi }, repos: { listCommitStatusesForRef: statusesApi } },
    paginate: vi
      .fn()
      .mockResolvedValueOnce([
        {
          type: "required_status_checks",
          parameters: {
            required_status_checks: [{ context: "Quality gates", integration_id: 123 }],
          },
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 1,
          name: "Quality gates",
          app: { id: 123 },
          head_sha: head,
          status: "completed",
          conclusion: "skipped",
        },
        {
          id: 2,
          name: "Quality gates",
          app: { id: 123 },
          head_sha: head,
          status: "completed",
          conclusion: "success",
        },
      ])
      .mockResolvedValueOnce([]),
  };
  const graphql = vi.fn().mockResolvedValue({
    repository: {
      pullRequest: {
        headRefOid: head,
        state: "OPEN",
        isDraft: false,
        baseRefName: "release/x",
        baseRef: { branchProtectionRule: null, refUpdateRule: null },
      },
    },
  });
  const run = vi.fn((fn: (octokit: typeof gh) => unknown) => fn(gh));
  const client = { graphql, run } as unknown as GithubClient;
  await expect(readRequiredCiBlocker(client, gd, 7, head)).resolves.toBeNull();
  expect(gh.paginate).toHaveBeenNthCalledWith(
    1,
    "GET /repos/{owner}/{repo}/rules/branches/{branch}",
    {
      ...gd,
      branch: "release/x",
      per_page: 100,
    },
  );
  expect(gh.paginate).toHaveBeenNthCalledWith(2, checksApi, {
    ...gd,
    ref: head,
    per_page: 100,
    filter: "latest",
  });
  expect(gh.paginate).toHaveBeenNthCalledWith(3, statusesApi, { ...gd, ref: head, per_page: 100 });
  await expect(readRequiredCiBlocker(client, gd, 7, "b".repeat(40))).resolves.toMatch(
    /Could not verify/,
  );
  expect(run).toHaveBeenCalledTimes(1);
});

it("retains the classic branch's pinned app rather than trusting an unrelated success", async () => {
  const { branchRequiredChecks } = await import("../src/services/github/required-ci");
  const classic = {
    requiresStatusChecks: true,
    requiredStatusCheckContexts: ["Quality gates"],
    requiredStatusChecks: [{ context: "Quality gates", app: { databaseId: 123 } }],
  };
  const pinned = branchRequiredChecks([], classic);
  expect(pinned).toEqual(required);
  expect(requiredCiBlocker(pinned, head, [check("success", { appId: 8 })])).toContain(
    "not reported",
  );
  expect(() => branchRequiredChecks([], { ...classic, requiredStatusChecks: [] })).toThrow();
});
