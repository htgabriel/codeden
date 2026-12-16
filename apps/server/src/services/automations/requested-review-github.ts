import {
  formalReviewRepository,
  hasFormalReview,
  submitFormalReview,
} from "../factory/formal-review";
import type { FactoryStore } from "../factory/store";
import type { GithubService } from "../github/github-service";
import type { OneShotPort } from "../utility";
import { REVIEW_SYSTEM, type RequestedPr, RequestedReview } from "./requested-review";

export function githubRequestedReview(
  github: GithubService,
  factory: FactoryStore,
  oneShot: OneShotPort,
  pilot: string | undefined,
): RequestedReview | undefined {
  // Explicit single-PR opt-in while the external path is being piloted.
  if (!pilot || !/^[1-9][0-9]*$/.test(pilot)) return undefined;
  const repoOf = (pr: RequestedPr) => github.githubRepo(pr.projectId);
  const params = (pr: RequestedPr) => ({ ...repoOf(pr), pull_number: pr.number });
  return new RequestedReview({
    login: () => process.env.CODEDEN_FORMAL_REVIEW_LOGIN,
    allowed: (projectId, number) => {
      if (String(number) !== pilot) return false;
      const repo = github.githubRepo(projectId);
      return (
        `${repo.owner}/${repo.repo}`.toLowerCase() === "htgabriel/futja" &&
        formalReviewRepository(repo)
      );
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
    alreadyReviewed: (pr, login) =>
      github.client.run((client) =>
        hasFormalReview(client, repoOf(pr), pr.number, pr.head ?? "", login),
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
    publish: async (pr, base, verdict) => {
      const client = await github.reviewerOctokit();
      await submitFormalReview(client, repoOf(pr), pr.number, pr.head ?? "", verdict, {
        requestedAtBase: base,
      });
    },
  });
}
