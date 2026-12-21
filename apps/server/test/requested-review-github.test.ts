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

const rolloutRepos = " htgabriel/FutJa, HTGABRIEL/OLHONOLANCE ";
const largeDiffRepos = " HTGabriel/OlhoNoLance ";
const large = { lines: 105, repos: largeDiffRepos };

it.each([
  ["approve", "FutJa", undefined, "42", {}],
  ["request_changes", "FutJa", rolloutRepos, undefined, {}],
  ["approve", "olhonolance", rolloutRepos, undefined, {}],
  ["approve", "olhonolance", rolloutRepos, undefined, large],
  ["approve", "FutJa", rolloutRepos, undefined, { ...large, error: /105.*greater than.*60000/ }],
  [
    "approve",
    "olhonolance",
    rolloutRepos,
    undefined,
    { lines: 105, repos: "*/olhonolance", error: /105.*greater than.*60000/ },
  ],
  [
    "approve",
    "olhonolance",
    rolloutRepos,
    undefined,
    { ...large, lines: 121, error: /121.*greater than.*120000/ },
  ],
  [
    "approve",
    "olhonolance",
    rolloutRepos,
    undefined,
    { ...large, incomplete: true, error: /did not return a complete diff/ },
  ],
  [
    "approve",
    "olhonolance",
    rolloutRepos,
    undefined,
    { ...large, malformed: true, error: /did not return a complete diff/ },
  ],
  [
    "approve",
    "olhonolance",
    rolloutRepos,
    undefined,
    { ...large, changedFiles: 31, error: /31.*greater than.*30/ },
  ],
] as [
  string,
  string,
  string | undefined,
  string | undefined,
  {
    lines?: number;
    repos?: string;
    incomplete?: boolean;
    malformed?: boolean;
    changedFiles?: number;
    error?: RegExp;
  },
][])(
  "enforces the requested-review policy for %s in %s (case %#)",
  async (verdict, repoName, rollout, pilot, testCase) => {
    vi.stubEnv("CODEDEN_FORMAL_REVIEW_LOGIN", login);
    vi.stubEnv("CODEDEN_FORMAL_REVIEW_REPO", "htgabriel/FutJa,htgabriel/olhonolance");
    const additions = testCase.lines ?? 1;
    const lines = Array.from({ length: additions }, (_, index) =>
      String(index).padStart(3, "0").padEnd(999, "z"),
    );
    const patch = testCase.lines
      ? [`@@ -1 +1,${additions} @@`, "-old", ...lines.map((line) => `+${line}`)].join("\n")
      : "@@ -1 +1 @@\n-old\n+new";
    const files = [
      {
        filename: "demo.ts",
        additions,
        deletions: 1,
        patch: testCase.incomplete
          ? patch.split("\n").slice(0, -1).join("\n")
          : testCase.malformed
            ? patch.replace(/^@@ /, "invalid hunk ")
            : patch,
      },
    ];
    const sent: { body: object; credential: string | null }[] = [];
    const prior: object[] = [];
    const timeline: object[] = [];
    const issue = `/repos/htgabriel/${repoName}/issues/42/timeline`;

    const compare = `/repos/htgabriel/${repoName}/compare/${base}...${head}`;
    const githubFetch = vi.fn(async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const url = new URL(String(input));
      const path = decodeURIComponent(url.pathname);
      if (path === issue) return Response.json(timeline);
      if (path === `/repos/htgabriel/${repoName}/pulls/42/comments`) return Response.json([]);
      if (path === `/repos/htgabriel/${repoName}/contents/scripts/rule.mjs`) {
        expect(url.searchParams.get("ref")).toBe(head);
        return Response.json({
          type: "file",
          size: 28,
          encoding: "base64",
          content: Buffer.from("line 1\nreviewed rule\nline 3").toString("base64"),
        });
      }
      if (path === "/user") return Response.json({ login });
      if (path === compare) return Response.json({ files });
      if (path === `/repos/htgabriel/${repoName}/pulls/42`)
        return Response.json({
          state: "open",
          draft: false,
          user: { login: "manual-author" },
          head: { sha: head, repo: { id: 1 } },
          base: { sha: base, repo: { id: 1 } },
          changed_files: testCase.changedFiles ?? 1,
          requested_reviewers: [{ login }],
        });
      if (path === `/repos/htgabriel/${repoName}/pulls/42/reviews`) {
        if (init?.method === "POST") {
          const published = {
            user: { login },
            state:
              JSON.parse(String(init.body)).event === "APPROVE" ? "APPROVED" : "CHANGES_REQUESTED",
            commit_id: head,
          };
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
    const oneShot = vi.fn(async (_provider: string, _request: { prompt: string }) =>
      JSON.stringify({
        verdict,
        summary: "Concrete finding.",
        vision: { aligned: true },
        tests: { adequate: verdict === "approve" },
        security: { concerns: [] },
      }),
    );
    const provider = { oneShot, available: () => ["claude"] };
    expect(
      githubRequestedReview(github, factory, provider, undefined, undefined, testCase.repos),
    ).toBeUndefined();
    const service = githubRequestedReview(
      github,
      factory,
      provider,
      pilot,
      rollout,
      testCase.repos,
    );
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
    if (testCase.error) {
      await expect(service.request(pr, request.reviewers)).rejects.toThrow(testCase.error);
      expect(oneShot).not.toHaveBeenCalled();
      expect(sent).toEqual([]);
      return;
    }
    expect(await service.request(pr, request.reviewers)).toBe("published");
    expect(await service.request(pr, request.reviewers)).toBe("ignored");
    expect(oneShot).toHaveBeenCalledOnce();
    const supplied = oneShot.mock.calls[0]?.[1].prompt ?? "";
    expect(supplied).toEqual(
      JSON.stringify(files.map(({ filename, ...file }) => ({ path: filename, ...file }))),
    );
    expect(JSON.stringify(oneShot.mock.calls)).not.toMatch(/read-only-token|review-only-token/);
    expect(sent).toEqual([
      {
        body: {
          commit_id: head,
          event: verdict === "approve" ? "APPROVE" : "REQUEST_CHANGES",
          body: expect.stringMatching(
            verdict === "approve"
              ? /Aprovado.*aaaaaaa[\s\S]*Concrete finding\./
              : /Pede ajustes.*aaaaaaa[\s\S]*Concrete finding\./,
          ),
          ...(verdict === "approve" ? { comments: [] } : {}),
        },
        credential: "token review-only-token",
      },
    ]);
    if (verdict !== "request_changes") return;
    // Same SHA, but only a new request from the author plus fresh evidence permits reassessment.
    prior[0] = {
      id: 7,
      user: { login },
      state: "CHANGES_REQUESTED",
      commit_id: head,
      submitted_at: "2026-12-21T02:21:10Z",
      body: "Prior finding",
    };
    const renewal = {
      id: 8,
      event: "review_requested",
      actor: { login: "manual-author" },
      requested_reviewer: { login },
      created_at: "2026-12-21T02:27:00Z",
    };
    timeline.push(renewal);
    expect(await service.request(pr, request.reviewers)).toBe("ignored");
    timeline.push({
      event: "commented",
      id: 9,
      user: { login: "manual-author" },
      created_at: "2026-12-21T02:26:00Z",
      updated_at: "2026-12-21T02:26:00Z",
      body: `See https://github.com/htgabriel/FutJa/blob/${head}/scripts/rule.mjs#L2-L2`,
    });
    timeline[0] = { ...renewal, created_at: "2026-12-21T02:20:00Z" };
    expect(await service.request(pr, request.reviewers)).toBe("ignored");
    timeline[0] = renewal;
    oneShot.mockResolvedValueOnce(
      JSON.stringify({
        verdict: "approve",
        summary: "Reassessed",
        vision: { aligned: true },
        tests: { adequate: true },
        security: { concerns: [] },
      }),
    );
    expect(await service.request(pr, request.reviewers)).toBe("published");
    expect(oneShot.mock.calls[1]?.[1].prompt).toContain("reviewed rule");
    expect(sent[1]?.body).toMatchObject({ event: "APPROVE", commit_id: head });
    expect(await service.request(pr, request.reviewers)).toBe("ignored");
    expect(sent).toHaveLength(2);
  },
);
