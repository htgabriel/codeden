import type { Octokit } from "@octokit/rest";

interface Repo {
  owner: string;
  repo: string;
  defaultBranch: string;
}

interface CancelledJob {
  name: string;
  details_url: string | null;
  app: { slug?: string | null } | null;
}

function runId(repo: Repo, job: CancelledJob): number | null {
  if (job.app?.slug !== "github-actions" || !job.details_url) return null;
  const url = URL.parse(job.details_url);
  if (url?.origin !== "https://github.com") return null;
  const match = /^\/([^/]+)\/([^/]+)\/actions\/runs\/(\d+)(?:\/job\/\d+)?$/.exec(url.pathname);
  if (
    !match ||
    match[1]?.toLowerCase() !== repo.owner.toLowerCase() ||
    match[2]?.toLowerCase() !== repo.repo.toLowerCase()
  )
    return null;
  const id = Number(match[3]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * An Actions cancellation isn't a test failure. Credit it only when each cancelled job
 * actually passed in its own workflow on the current, descendant default-branch push.
 * A replacement failure belongs to that newer head, not the cancelled older run.
 */
export async function coveredMainCancellation(
  api: Octokit,
  repo: Repo,
  sha: string,
  cancelled: CancelledJob[],
): Promise<boolean> {
  const jobs = cancelled.map((job) => ({ job, run: runId(repo, job) }));
  if (jobs.length === 0 || jobs.some(({ run }) => run === null)) return false;
  const ownerRepo = { owner: repo.owner, repo: repo.repo };
  const { data: branch } = await api.rest.repos.getBranch({
    ...ownerRepo,
    branch: repo.defaultBranch,
  });
  const head = branch.commit.sha;
  if (head === sha) return false;
  const { data: comparison } = await api.rest.repos.compareCommitsWithBasehead({
    ...ownerRepo,
    basehead: `${sha}...${head}`,
    per_page: 1,
  });
  if (comparison.status !== "ahead" || comparison.merge_base_commit.sha !== sha) return false;

  const byRun = new Map<number, string[]>();
  for (const { run, job } of jobs) {
    if (run === null) return false;
    byRun.set(run, [...(byRun.get(run) ?? []), job.name]);
  }
  for (const [runId, names] of byRun) {
    const { data: old } = await api.rest.actions.getWorkflowRun({ ...ownerRepo, run_id: runId });
    if (
      old.id !== runId ||
      old.head_sha !== sha ||
      old.head_branch !== repo.defaultBranch ||
      old.event !== "push" ||
      old.status !== "completed" ||
      old.conclusion !== "cancelled"
    )
      return false;
    const { data: recent } = await api.rest.actions.listWorkflowRuns({
      ...ownerRepo,
      workflow_id: old.workflow_id,
      branch: repo.defaultBranch,
      event: "push",
      head_sha: head,
      per_page: 10,
    });
    const replacement = recent.workflow_runs
      .filter(
        (run) =>
          run.workflow_id === old.workflow_id &&
          run.event === "push" &&
          run.head_branch === repo.defaultBranch &&
          run.head_sha === head &&
          run.run_number > old.run_number,
      )
      .sort((a, b) => b.run_number - a.run_number)[0];
    if (replacement?.status !== "completed" || replacement.conclusion !== "success") return false;
    const { data: result } = await api.rest.actions.listJobsForWorkflowRun({
      ...ownerRepo,
      run_id: replacement.id,
      filter: "latest",
      per_page: 100,
    });
    if (
      !names.every((name) =>
        result.jobs.some(
          (job) => job.name === name && job.status === "completed" && job.conclusion === "success",
        ),
      )
    )
      return false;
  }
  return true;
}
