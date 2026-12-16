import { expect, it, vi } from "vitest";
import type { GithubClient } from "../src/services/github/client";
import { readReviewThreads } from "../src/services/github/review-threads";

const repo = { owner: "acme", repo: "app" };
const head = "a".repeat(40);
const url = "https://github.com/acme/app/pull/7#discussion_r12";
const mock = (headRefOid: string, nodes: unknown[], next: string | null = null) => ({
  repository: {
    pullRequest: {
      headRefOid,
      reviewThreads: { nodes, pageInfo: { hasNextPage: next !== null, endCursor: next } },
    },
  },
});
const thread = (isResolved: boolean) => ({
  isResolved,
  path: "src/app.ts",
  line: 12,
  comments: { nodes: [{ url }] },
});

it("reads all pages and lists only unresolved conversations with safe links", async () => {
  const graphql = vi
    .fn()
    .mockResolvedValueOnce(mock(head, [thread(true)], "next-page"))
    .mockResolvedValueOnce(
      mock(head, [
        thread(false),
        { ...thread(false), comments: { nodes: [{ url: "javascript:bad" }] } },
      ]),
    );
  const client = { graphql } as unknown as Pick<GithubClient, "graphql">;
  await expect(readReviewThreads(client, repo, 7, head)).resolves.toEqual([
    { path: "src/app.ts", line: 12, url },
    { path: "src/app.ts", line: 12, url: null },
  ]);
  expect(graphql.mock.calls[1]?.[1]).toMatchObject({ cursor: "next-page" });
  expect(graphql.mock.calls[0]?.[0]).not.toMatch(/\bbody\b/);
});

it("does not accept a moved head, partial data, or a repeated cursor as clear", async () => {
  for (const pages of [
    [mock(head, [], "page"), mock("b".repeat(40), [])],
    [mock(head, [], "page"), mock(head, [], "page")],
    [mock(head, [{ path: "src/app.ts" }])],
    [{ repository: { pullRequest: null } }],
  ]) {
    const graphql = vi.fn();
    for (const response of pages) graphql.mockResolvedValueOnce(response);
    const client = { graphql } as unknown as Pick<GithubClient, "graphql">;
    await expect(readReviewThreads(client, repo, 7, head)).rejects.toThrow();
  }
});
