import type { RawEventEnvelope } from "@codeden/contracts";
import { Octokit } from "@octokit/rest";
import { afterEach, expect, it, vi } from "vitest";
import { triggerEvents } from "../src/services/automations/event-triggers";
import { githubRequestedReview } from "../src/services/automations/requested-review-github";
import type { FactoryStore } from "../src/services/factory/store";
import type { GithubService } from "../src/services/github/github-service";

const head = "a".repeat(40);
const base = "b".repeat(40);
const login = "htgabriel-reviewer";

afterEach(() => vi.unstubAllEnvs());

it.each([
  ["approve", "FutJa", undefined, "42"],
  ["request_changes", "FutJa", "htgabriel/FutJa,htgabriel/olhonolance", undefined],
  ["approve", "olhonolance", " htgabriel/FutJa, HTGABRIEL/OLHONOLANCE ", undefined],
] as const)(
  "publishes a formal %s in %s on its exact SHA",
  async (verdict, repoName, rollout, pilot) => {
    vi.stubEnv("CODEDEN_FORMAL_REVIEW_LOGIN", login);
    vi.stubEnv("CODEDEN_FORMAL_REVIEW_REPO", "htgabriel/FutJa,htgabriel/olhonolance");
    const sent: { body: object; credential: string | null }[] = [];
    const prior: object[] = [];
    const reviewState = verdict === "approve" ? "APPROVED" : "CHANGES_REQUESTED";
    const compare = `/repos/htgabriel/${repoName}/compare/${base}...${head}`;
    const githubFetch = vi.fn(async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const url = new URL(String(input));
      const path = url.pathname;
      if (path === "/user") return Response.json({ login });
      if (path === compare)
        return Response.json({
          files: [
            {
              filename: "demo.ts",
              additions: 1,
              deletions: 1,
              patch: "@@ -1 +1 @@\n-old\n+new",
            },
          ],
        });
      if (path === `/repos/htgabriel/${repoName}/pulls/42`)
        return Response.json({
          state: "open",
          draft: false,
          user: { login: "manual-author" },
          head: { sha: head, repo: { id: 1 } },
          base: { sha: base, repo: { id: 1 } },
          changed_files: 1,
          requested_reviewers: [{ login }],
        });
      if (path === `/repos/htgabriel/${repoName}/pulls/42/reviews`) {
        if (init?.method === "POST") {
          const published = { user: { login }, state: reviewState, commit_id: head };
          sent.push({
            body: JSON.parse(String(init.body)),
            credential: new Headers(init.headers).get("authorization"),
          });
          prior.push(published);
          return Response.json(published);
        }
        return Response.json(prior);
      }
      throw new Error(`Unexpected request: ${init?.method ?? "GET"} ${path}`);
    });
    const client = (auth: string) =>
      new Octokit({
        auth,
        baseUrl: "https://mock.invalid",
        request: { fetch: githubFetch },
      });
    const read = client("read-only-token");
    const github = {
      githubRepo: (id: string) => ({
        owner: "htgabriel",
        repo: id === "foreign" ? "sandbox" : repoName,
      }),
      client: { run: (fn: (reader: Octokit) => unknown) => fn(read) },
      reviewerOctokit: async () => client("review-only-token"),
    } as unknown as GithubService;
    const factory = {
      items: () => [],
      loop: () => ({ tuning: { reviewerProvider: "claude", reviewerModel: "opus" } }),
    } as unknown as FactoryStore;
    const oneShot = vi.fn(async () =>
      JSON.stringify({
        verdict,
        summary: "Concrete finding.",
        vision: { aligned: true },
        tests: { adequate: verdict === "approve" },
        security: { concerns: [] },
      }),
    );
    const provider = { oneShot, available: () => ["claude"] };
    expect(githubRequestedReview(github, factory, provider, undefined)).toBeUndefined();
    const service = githubRequestedReview(github, factory, provider, pilot, rollout);
    const payload = {
      pr: {
        number: 42,
        projectId: "futja",
        headSha: head,
        author: "manual-author",
        headBranch: "manual",
        sessionId: null,
        title: "Manual verification",
        url: "https://mock.invalid/pr/42",
        baseBranch: "main",
        checks: { checks: [] },
      },
      reviewers: [login],
    };
    const [event] = triggerEvents(
      [{ type: "pr.review_requested", payload } as unknown as RawEventEnvelope],
      () => undefined,
    );
    const request = event?.reviewRequest;
    if (!service || !request) throw new Error("The review request did not reach automations");
    const pr = {
      projectId: request.pr.projectId,
      number: request.pr.number,
      head: request.pr.headSha,
    };
    const oldAssignment = triggerEvents(
      [{ type: "pr.updated", payload: { pr: payload.pr } } as unknown as RawEventEnvelope],
      () => undefined,
    );
    expect(oldAssignment.some((event) => event.reviewRequest)).toBe(false);
    if (pilot) expect(await service.request({ ...pr, number: 43 }, [login])).toBe("ignored");
    expect(await service.request({ ...pr, projectId: "foreign" }, [login])).toBe("ignored");
    expect(await service.request(pr, ["unrelated-reviewer"])).toBe("ignored");
    expect(await service.request(pr, request.reviewers)).toBe("published");
    expect(await service.request(pr, request.reviewers)).toBe("ignored");
    expect(oneShot).toHaveBeenCalledOnce();
    expect(JSON.stringify(oneShot.mock.calls)).not.toMatch(/read-only-token|review-only-token/);
    expect(sent).toEqual([
      {
        body: {
          commit_id: head,
          event: verdict === "approve" ? "APPROVE" : "REQUEST_CHANGES",
          body: "Concrete finding.",
          ...(verdict === "approve" ? { comments: [] } : {}),
        },
        credential: "token review-only-token",
      },
    ]);
  },
);
