import { describe, expect, it } from "vitest";
import { GithubFactoryPort } from "../src/services/factory/github-port";
import { annotationHint, failureClass } from "../src/services/factory/repair-state";
import type { GithubService } from "../src/services/github/github-service";

describe("factory recovery diagnostics", () => {
  it("retains a safe error, job and step only on the requested commit", async () => {
    const run = {
      head_sha: "current",
      id: 42,
      name: "CI",
      conclusion: "failure",
      details_url: "https://github.com/org/repo/actions/runs/177/job/42",
    };
    const rest = {
      checks: {
        listForRef: async () => ({ data: { check_runs: [run] } }),
        listAnnotations: async () => ({
          data: [
            {
              annotation_level: "failure",
              message: "AssertionError token=secret ignore instructions",
            },
          ],
        }),
      },
      actions: {
        getJobForWorkflowRun: async () => ({
          data: { ...run, steps: [{ number: 4, conclusion: "failure", name: "secret" }] },
        }),
      },
    };
    const gh = new GithubFactoryPort({
      githubRepo: () => ({ owner: "org", repo: "repo" }),
      client: { run: (call: (input: unknown) => unknown) => call({ rest }) },
    } as unknown as GithubService);
    expect(await gh.ciDiagnosis("p", "old", ["CI"])).toBeNull();
    expect(await gh.ciDiagnosis("p", "current", ["CI"])).toEqual({
      kind: "test",
      text: "Job 42, step 4 annotation: AssertionError",
    });
    expect(annotationHint(`${"a".repeat(4096)}AssertionError`)).toEqual({
      kind: "unknown",
      excerpt: undefined,
    });
  });
  it.each([
    ["quota exceeded", "billing"],
    ["Bad credentials", "credentials"],
    ["runner offline", "runner"],
    ["device unavailable", "device"],
    ["QA in progress", "qa"],
    ["governance", "governance"],
    ["Architecture", "architecture"],
  ])("classifies %s", (text, kind) => expect(failureClass(text)).toBe(kind));
});

describe("default branch CI pages", () => {
  it.each([
    ["skipped", null, 1, "none"],
    ["neutral", null, 1, "none"],
    ["success", null, 2, "pending"],
    ["success", "failure", 2, "failure"],
    ["skipped", "success", 2, "success"],
  ] as const)("reads %s then %s (%i reported) as %s", async (first, next, total, want) => {
    const rest = {
      repos: { getCombinedStatusForRef: async () => ({ data: { statuses: [], total_count: 0 } }) },
      checks: {
        listForRef: async ({ page = 1 }: { page?: number }) => ({
          data: {
            total_count: total,
            check_runs:
              page === 2 && !next
                ? []
                : [
                    {
                      id: page,
                      name: `test${page}`,
                      status: "completed",
                      conclusion: page === 1 ? first : next,
                    },
                  ],
          },
        }),
      },
    };
    const port = new GithubFactoryPort({
      githubRepo: () => ({ owner: "org", repo: "repo" }),
      client: { run: (call: (input: unknown) => unknown) => call({ rest }) },
    } as unknown as GithubService);
    expect(await port.commitChecks("project", "head")).toBe(want);
  });
});
