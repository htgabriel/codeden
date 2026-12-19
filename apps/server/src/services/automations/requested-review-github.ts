import {
  formalReviewRepository,
  hasFormalReview,
  submitFormalReview,
} from "../factory/formal-review";
import type { FactoryStore } from "../factory/store";
import type { GithubService } from "../github/github-service";
import type { OneShotPort } from "../utility";
import { REVIEW_SYSTEM, type RequestedPr, RequestedReview } from "./requested-review";

function exactRepos(value: string | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter((entry) => /^[a-z0-9-]+\/[a-z0-9_.-]+$/.test(entry)),
  );
}

export function githubRequestedReview(
  github: GithubService,
  factory: FactoryStore,
  oneShot: OneShotPort,
  pilot: string | undefined,
  rollout: string | undefined = undefined,
  largeDiffRollout: string | undefined = undefined,
): RequestedReview | undefined {
  const enabledRepos = exactRepos(rollout);
  const largeDiffRepos = exactRepos(largeDiffRollout);
  const enabledPilot = pilot !== undefined && /^[1-9][0-9]*$/.test(pilot);
  if (!enabledPilot && enabledRepos.size === 0) return undefined;
  const repoOf = (pr: RequestedPr) => github.githubRepo(pr.projectId);
  const params = (pr: RequestedPr) => ({ ...repoOf(pr), pull_number: pr.number });
  return new RequestedReview({
    login: () => process.env.CODEDEN_FORMAL_REVIEW_LOGIN,
    allowed: (projectId, number) => {
      const repo = github.githubRepo(projectId);
      const key = `${repo.owner}/${repo.repo}`.toLowerCase();
      return (
        formalReviewRepository(repo) &&
        (enabledRepos.has(key) ||
          (enabledPilot && key === "htgabriel/futja" && String(number) === pilot))
      );
    },
    allowLargeDiff: (projectId) => {
      const { owner, repo } = github.githubRepo(projectId);
      return largeDiffRepos.has(`${owner}/${repo}`.toLowerCase());
    },
    owned: (pr) => factory.items(pr.projectId).some((item) => item.pr?.number === pr.number),
    loadPr: (pr) =>
      github.client.run(async (client) => {
        const { data } = await client.rest.pulls.get(params(pr));
        return {
          open: data.state === "open",
          draft: data.draft ?? false,
          head: data.head.sha,
          base: data.base.sha,
          author: data.user?.login ?? null,
          sameRepo: data.head.repo?.id === data.base.repo?.id && data.base.repo?.id != null,
          reviewers: (data.requested_reviewers ?? []).map(({ login }) => login),
          changedFiles: data.changed_files,
        };
      }),
    compare: (pr, base) =>
      github.client.run(async (client) => {
        const { data } = await client.rest.repos.compareCommitsWithBasehead({
          ...repoOf(pr),
          basehead: `${base}...${pr.head}`,
        });
        return (data.files ?? []).map((file) => ({
          path: file.filename,
          additions: file.additions,
          deletions: file.deletions,
          patch: file.patch ?? null,
        }));
      }),
    alreadyReviewed: (pr, login, draft) =>
      github.client.run((client) =>
        hasFormalReview(client, repoOf(pr), pr.number, pr.head ?? "", login, draft),
      ),
    assess: async (projectId, diff) => {
      const tuning = factory.loop(projectId)?.tuning;
      // The Claude one-shot adapter runs without tools, MCP, project settings or PR code.
      if (tuning?.reviewerProvider !== "claude" || !oneShot.available().includes("claude"))
        throw new Error("The tool-less pilot needs the project's configured Claude reviewer");
      return oneShot.oneShot("claude", {
        prompt: diff,
        system: REVIEW_SYSTEM,
        model: tuning.reviewerModel ?? "opus",
        timeoutMs: 120_000,
      });
    },
    publish: async (pr, base, verdict, draft) => {
      const client = await github.reviewerOctokit();
      await submitFormalReview(client, repoOf(pr), pr.number, pr.head ?? "", verdict, {
        requestedAtBase: base,
        draftFeedback: draft,
      });
    },
  });
}
