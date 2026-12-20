import type { Octokit } from "@octokit/rest";

// Both workflows read the latest PR body via the API, even on a rerun.
// Extranet already listens for edits. Never run an arbitrary workflow or fork.
export async function recheckReport(
  api: Octokit,
  repo: { owner: string; repo: string },
  number: number,
  sha: string,
) {
  const name = (repo.owner + "/" + repo.repo).toLowerCase();
  const step =
    name === "htgabriel/futja"
      ? "Atribuição de IA (commits e corpo do PR)"
      : name === "htgabriel/olhonolance"
        ? "Verificação do PR"
        : null;
  if (!step) return false;
  const runs = await api.rest.actions.listWorkflowRuns({
    ...repo,
    workflow_id: "quality.yml",
    event: "pull_request",
    head_sha: sha,
    per_page: 10,
  });
  const run = runs.data.workflow_runs.find((r) =>
    r.pull_requests?.some((p) => p.number === number),
  );
  if (
    !run ||
    run.status !== "completed" ||
    run.conclusion !== "failure" ||
    run.event !== "pull_request" ||
    run.head_sha !== sha ||
    run.run_attempt !== 1 ||
    run.path !== ".github/workflows/quality.yml"
  )
    return false;
  const jobs = await api.rest.actions.listJobsForWorkflowRun({
    ...repo,
    run_id: run.id,
    filter: "latest",
    per_page: 100,
  });
  const job = jobs.data.jobs.find(
    (j) =>
      j.head_sha === sha &&
      j.conclusion === "failure" &&
      j.steps?.some((s) => s.name === step && s.conclusion === "failure"),
  );
  if (!job) return false;
  const { data: pr } = await api.rest.pulls.get({ ...repo, pull_number: number });
  if (
    pr.state !== "open" ||
    pr.draft ||
    pr.head.sha !== sha ||
    pr.head.repo?.full_name.toLowerCase() !== name ||
    pr.base.ref !== "main"
  )
    return false;
  await api.rest.actions.reRunJobForWorkflowRun({ ...repo, job_id: job.id });
  return true;
}
