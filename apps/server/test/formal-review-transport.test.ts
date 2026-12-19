import { ReviewVerdict } from "@codeden/contracts";
import type { Octokit } from "@octokit/rest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { formalReviewRepository, submitFormalReview } from "../src/services/factory/formal-review";
import { APPROVE } from "./support/factory-steps";

const HEAD = "a".repeat(40);
const repo = { owner: "acme", repo: "app" };
const approved = ReviewVerdict.parse(APPROVE);
function fake() {
  const auth = vi.fn().mockResolvedValue({ data: { login: "designated-reviewer" } });
  const get = vi.fn().mockResolvedValue({
    data: { state: "open", draft: false, head: { sha: HEAD }, user: { login: "builder" } },
  });
  const createReview = vi.fn().mockResolvedValue({
    data: { user: { login: "designated-reviewer" }, state: "APPROVED", commit_id: HEAD },
  });
  const paginate = vi.fn().mockResolvedValue([]);
  const client = {
    rest: { users: { getAuthenticated: auth }, pulls: { get, createReview, listReviews: vi.fn() } },
    paginate,
  } as unknown as Octokit;
  return { auth, get, createReview, paginate, client };
}

beforeEach(() => vi.stubEnv("CODEDEN_FORMAL_REVIEW_LOGIN", "designated-reviewer"));
afterEach(() => vi.unstubAllEnvs());

it("opts in only exact repositories when configuring more than one", () => {
  vi.stubEnv("CODEDEN_FORMAL_REVIEW_REPO", " htgabriel/FutJa, HTGABRIEL/olhonolance , ");
  expect(formalReviewRepository({ owner: "htgabriel", repo: "FutJa" })).toBe(true);
  expect(formalReviewRepository({ owner: "htgabriel", repo: "olhonolance" })).toBe(true);
  expect(formalReviewRepository({ owner: "htgabriel", repo: "olhonolance-fork" })).toBe(false);
  expect(formalReviewRepository({ owner: "other", repo: "olhonolance" })).toBe(false);
});

it("preserves single-repository setups and defaults to no opt-in", () => {
  vi.stubEnv("CODEDEN_FORMAL_REVIEW_REPO", "htgabriel/FutJa");
  expect(formalReviewRepository({ owner: "htgabriel", repo: "FutJa" })).toBe(true);
  expect(formalReviewRepository({ owner: "htgabriel", repo: "olhonolance" })).toBe(false);
  vi.stubEnv("CODEDEN_FORMAL_REVIEW_REPO", undefined);
  expect(formalReviewRepository({ owner: "htgabriel", repo: "FutJa" })).toBe(false);
});

it("maps the verdict and inline comments to a real review pinned to the reviewed SHA", async () => {
  const gh = fake();
  const comment = {
    path: "src/app.ts",
    line: 21,
    side: "RIGHT" as const,
    body: "Check the empty state.",
  };
  gh.createReview.mockResolvedValue({
    data: { user: { login: "designated-reviewer" }, state: "CHANGES_REQUESTED", commit_id: HEAD },
  });
  await submitFormalReview(gh.client, repo, 7, HEAD, {
    ...approved,
    verdict: "request_changes",
    inlineComments: [
      { ...comment, blocking: true },
      { ...comment, blocking: false, body: "Optional wording adjustment." },
    ],
  });
  expect(gh.createReview).toHaveBeenCalledWith({
    ...repo,
    pull_number: 7,
    commit_id: HEAD,
    event: "REQUEST_CHANGES",
    body: expect.stringMatching(
      /Pede ajustes.*aaaaaaa[\s\S]*Sugestões opcionais[\s\S]*Optional wording adjustment\./,
    ),
    comments: [comment],
  });
});

it("does not repost an already published approval for exactly this head", async () => {
  const gh = fake();
  gh.paginate.mockResolvedValue([
    { user: { login: "designated-reviewer" }, commit_id: HEAD, state: "APPROVED" },
  ]);
  await submitFormalReview(gh.client, repo, 7, HEAD, approved);
  expect(gh.createReview).not.toHaveBeenCalled();
});

it("does not post after the head moves or from the builder account", async () => {
  const gh = fake();
  gh.get.mockResolvedValueOnce({ data: { state: "open", head: { sha: "b".repeat(40) } } });
  await expect(submitFormalReview(gh.client, repo, 7, HEAD, approved)).rejects.toThrow("moved");
  gh.auth.mockResolvedValueOnce({ data: { login: "builder" } });
  await expect(submitFormalReview(gh.client, repo, 7, HEAD, approved)).rejects.toThrow(
    "different GitHub account",
  );
  expect(gh.createReview).not.toHaveBeenCalled();
});

it("does not silently reapprove a dismissed review", async () => {
  const gh = fake();
  gh.paginate.mockResolvedValue([
    { user: { login: "designated-reviewer" }, commit_id: HEAD, state: "DISMISSED" },
  ]);
  await expect(submitFormalReview(gh.client, repo, 7, HEAD, approved)).rejects.toThrow(
    "human decision",
  );
  expect(gh.createReview).not.toHaveBeenCalled();
});

it("moves approval suggestions into the summary without opening inline threads", async () => {
  const gh = fake();
  await submitFormalReview(gh.client, repo, 7, HEAD, {
    ...approved,
    inlineComments: [
      { path: "src/app.ts", line: 21, side: "RIGHT", body: "Optional: clarify the label." },
    ],
  });
  const sent = gh.createReview.mock.calls[0]?.[0];
  expect(sent).toMatchObject({ event: "APPROVE", comments: [] });
  expect(sent?.body).toContain(approved.summary);
  expect(sent?.body).toContain("**Aprovado** · `aaaaaaa`");
  expect(sent?.body).toContain("**Sugestões opcionais**");
  expect(sent?.body).toContain("`src/app.ts:21`");
  expect(sent?.body).toContain("Optional: clarify the label.");
});

it("does not publish an approval that contradicts explicit blocking findings", async () => {
  for (const blocker of [
    { security: { concerns: ["Sensitive data logged"] } },
    { criteria: [{ criterion: "Regression covered", met: false }] },
    { tests: { adequate: false } },
    { vision: { aligned: false } },
    {
      inlineComments: [
        { path: "src/app.ts", line: 21, side: "RIGHT" as const, body: "Must fix", blocking: true },
      ],
    },
  ]) {
    const gh = fake();
    await expect(
      submitFormalReview(gh.client, repo, 7, HEAD, { ...approved, ...blocker }),
    ).rejects.toThrow("Approval has unresolved blocking findings");
    expect(gh.createReview).not.toHaveBeenCalled();
  }
});

it("resolves only explicitly verified prior threads owned by the designated reviewer", async () => {
  const gh = fake();
  const graphql = vi.fn();
  Object.assign(gh.client, { graphql });
  const thread = (id: string, comment: number, author: string, old = true) => ({
    id,
    isResolved: false,
    viewerCanResolve: true,
    comments: {
      totalCount: 1,
      nodes: [
        {
          url: `https://github.com/acme/app/pull/7#discussion_r${comment}`,
          body: "Verify this correction on the new head.",
          author: { login: author },
          pullRequestReview: {
            state: "CHANGES_REQUESTED",
            commit: { oid: old ? "b".repeat(40) : HEAD },
          },
        },
      ],
    },
  });
  graphql.mockImplementation(async (query: string) =>
    query.startsWith("mutation")
      ? { resolveReviewThread: { thread: { isResolved: true } } }
      : {
          repository: {
            pullRequest: {
              headRefOid: HEAD,
              reviewThreads: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  thread("owned", 111, "designated-reviewer"),
                  thread("also-owned", 117, "designated-reviewer"),
                  thread("human", 112, "human-reviewer"),
                  thread("not-attested", 113, "designated-reviewer"),
                  thread("stale-attestation", 115, "designated-reviewer"),
                  {
                    ...thread("with-reply", 116, "designated-reviewer"),
                    comments: {
                      ...thread("with-reply", 116, "designated-reviewer").comments,
                      totalCount: 2,
                    },
                  },
                  thread("same-sha", 114, "designated-reviewer", false),
                ],
              },
            },
          },
        },
  );
  const verification = (comment: number) => ({
    url: `https://github.com/acme/app/pull/7#discussion_r${comment}`,
    head: HEAD,
    evidence: "A specific fix was verified by the reviewer.",
  });
  await submitFormalReview(gh.client, repo, 7, HEAD, {
    ...approved,
    verifiedThreads: [
      verification(111),
      verification(117),
      verification(112),
      verification(114),
      { ...verification(115), head: "c".repeat(40) },
      verification(116),
    ],
  });
  expect(graphql.mock.calls.filter(([query]) => query.startsWith("mutation"))).toEqual([
    [expect.any(String), { id: "owned" }],
    [expect.any(String), { id: "also-owned" }],
  ]);
  expect(gh.createReview).toHaveBeenCalledWith(expect.objectContaining({ commit_id: HEAD }));
});

it("publishes an explicitly requested draft as feedback, never as approval", async () => {
  const gh = fake();
  gh.get.mockResolvedValue({
    data: {
      state: "open",
      draft: true,
      head: { sha: HEAD },
      base: { sha: HEAD },
      user: { login: "builder" },
      requested_reviewers: [{ login: "designated-reviewer" }],
    },
  });
  gh.createReview.mockResolvedValue({
    data: { user: { login: "designated-reviewer" }, state: "COMMENTED", commit_id: HEAD },
  });
  await submitFormalReview(gh.client, repo, 7, HEAD, approved, {
    requestedAtBase: HEAD,
    draftFeedback: true,
  });
  expect(gh.createReview).toHaveBeenCalledWith(
    expect.objectContaining({
      event: "COMMENT",
      commit_id: HEAD,
      body: expect.stringMatching(
        /codeden-requested-draft-review[\s\S]*Rascunho · Sem bloqueios.*aaaaaaa[\s\S]*sem aprovação de merge/,
      ),
    }),
  );
});
