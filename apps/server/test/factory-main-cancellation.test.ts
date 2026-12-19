import { describe, expect, it, vi } from "vitest";
import { GithubFactoryPort } from "../src/services/factory/github-port";
import type { GithubService } from "../src/services/github/github-service";

const old = "7f16bcd51748b6de83d06caa9ba6ee7483a3d553";
const current = "65b86003f2199f8649126bdabf4cbe563365eaf2";

function setup(
  options: { ancestry?: string; replacement?: string; oldFailure?: boolean; job?: string } = {},
) {
  const replacement = options.replacement ?? "success";
  const original = {
    id: 50460489518,
    run_number: 17,
    workflow_id: 42,
    event: "push",
    head_branch: "main",
    head_sha: old,
    conclusion: "cancelled",
    status: "completed",
  };
  const next = {
    ...original,
    id: 50460818626,
    run_number: 18,
    head_sha: current,
    conclusion: replacement === "pending" ? null : replacement,
    status: replacement === "pending" ? "in_progress" : "completed",
  };
  const response = <T>(data: T) => ({ data });
  const lists = vi.fn(async () => response({ workflow_runs: [next] }));
  const rest = {
    repos: {
      getCombinedStatusForRef: async () => response({ statuses: [] }),
      getBranch: async () => response({ commit: { sha: current } }),
      compareCommitsWithBasehead: async () =>
        response({ status: options.ancestry ?? "ahead", merge_base_commit: { sha: old } }),
    },
    actions: {
      getWorkflowRun: async () => response(original),
      listWorkflowRuns: lists,
      listJobsForWorkflowRun: async () =>
        response({
          jobs: [
            { name: options.job ?? "Quality gates", conclusion: "success", status: "completed" },
          ],
        }),
    },
    checks: {
      listForRef: async () =>
        response({
          check_runs: [
            {
              id: 1,
              name: "Quality gates",
              app: { id: 15368, slug: "github-actions" },
              status: "completed",
              conclusion: "cancelled",
              details_url: "https://github.com/htgabriel/FutJa/actions/runs/50460489518/job/999",
            },
            ...(options.oldFailure
              ? [
                  {
                    id: 2,
                    name: "Other CI",
                    app: { id: 15368, slug: "github-actions" },
                    status: "completed",
                    conclusion: "failure",
                  },
                ]
              : []),
          ],
        }),
    },
  };
  const github = {
    githubRepo: () => ({ owner: "htgabriel", repo: "FutJa", defaultBranch: "main" }),
    client: { run: (f: (octokit: { rest: typeof rest }) => unknown) => f({ rest }) },
  } as unknown as GithubService;
  return { port: new GithubFactoryPort(github), lists };
}

describe("main CI cancelled by a replacement push", () => {
  it("credits only the same workflow's successful check on the current descendant", async () => {
    const { port, lists } = setup();
    await expect(port.commitChecks("p", old)).resolves.toBe("success");
    expect(lists).toHaveBeenCalledWith(
      expect.objectContaining({
        workflow_id: 42,
        branch: "main",
        event: "push",
        head_sha: current,
      }),
    );
  });

  it.each([
    { ancestry: "diverged" },
    { replacement: "pending" },
    { replacement: "failure" },
    { job: "Different job" },
  ])(
    "does not blame the cancelled older merge without equivalent green evidence (%j)",
    async (option) => {
      const { port } = setup(option);
      await expect(port.commitChecks("p", old)).resolves.toBe("pending");
    },
  );

  it("keeps a real failure on the old commit red", async () => {
    const { port, lists } = setup({ oldFailure: true });
    await expect(port.commitChecks("p", old)).resolves.toBe("failure");
    expect(lists).not.toHaveBeenCalled();
  });
});
