import type { Octokit } from "@octokit/rest";
import { expect, it, vi } from "vitest";
import { recheckReport } from "../src/services/github/recheck-report";

const pr = {
  number: 15,
  head: { sha: "abc", repo: { full_name: "htgabriel/FutJa" } },
  base: { ref: "main" },
  state: "open",
  draft: false,
};
const repo = { owner: "htgabriel", repo: "FutJa" };
const run = {
  id: 7,
  status: "completed",
  conclusion: "failure",
  event: "pull_request",
  path: ".github/workflows/quality.yml",
  head_sha: "abc",
  run_attempt: 1,
  pull_requests: [{ number: 15 }],
};
const job = {
  id: 11,
  head_sha: "abc",
  conclusion: "failure",
  steps: [{ name: "Atribuição de IA (commits e corpo do PR)", conclusion: "failure" }],
};
it.each([
  [run, job, true],
  [{ ...run, run_attempt: 2 }, job, false],
  [{ ...run, head_sha: "old" }, job, false],
  [{ ...run, pull_requests: [{ number: 3 }] }, job, false],
  [{ ...run, conclusion: "cancelled" }, job, false],
  [run, { ...job, steps: [{ name: "Tests", conclusion: "failure" }] }, false],
] as const)(
  "restricts report-only retries to the original failed governance job %j",
  async (r, j, allowed) => {
    const retry = vi.fn();
    const api = {
      rest: {
        actions: {
          listWorkflowRuns: async () => ({ data: { workflow_runs: [r] } }),
          listJobsForWorkflowRun: async () => ({ data: { jobs: [j] } }),
          reRunJobForWorkflowRun: retry,
        },
        pulls: { get: async () => ({ data: pr }) },
      },
    } as unknown as Octokit;
    expect(await recheckReport(api, repo, pr.number, pr.head.sha)).toBe(allowed);
    expect(retry).toHaveBeenCalledTimes(allowed ? 1 : 0);
  },
);
