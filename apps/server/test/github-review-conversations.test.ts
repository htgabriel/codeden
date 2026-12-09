import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGithubEnv, type GithubEnv } from "./support/github-env";

const HEAD = "a".repeat(40);
const URL = "https://github.com/acme/widgets/pull/1#discussion_r123";
let env: GithubEnv;

beforeEach(() => {
  env = createGithubEnv();
  env.gh.addPr("feature/focus", {}, { headSha: HEAD });
  vi.stubEnv("CODEDEN_FORMAL_REVIEW_REPO", "acme/widgets");
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await env.close();
});

function threadPage(isResolved: boolean, headRefOid = HEAD) {
  return {
    repository: {
      pullRequest: {
        headRefOid,
        reviewThreads: {
          nodes: [
            { path: "src/focus.tsx", line: 21, isResolved, comments: { nodes: [{ url: URL }] } },
          ],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      },
    },
  };
}

function mockThreads() {
  const original = env.service.client.graphql.bind(env.service.client);
  const result = vi.fn().mockResolvedValue(threadPage(false));
  vi.spyOn(env.service.client, "graphql").mockImplementation((query, variables) =>
    query.startsWith("query ReviewThreads") ? result() : original(query, variables),
  );
  return result;
}

describe("GitHub formal review conversations", () => {
  it("exposes unresolved locations in the live details and marks failed reads unknown", async () => {
    const query = mockThreads();
    await expect(env.service.getPrDetails("p-gh:1")).resolves.toMatchObject({
      unresolvedReviewThreads: [{ path: "src/focus.tsx", line: 21, url: URL }],
    });
    query.mockRejectedValueOnce(new Error("GraphQL unavailable"));
    await expect(env.service.getPrDetails("p-gh:1")).resolves.toMatchObject({
      unresolvedReviewThreads: null,
    });
  });

  it("lets Factory skip the details read when it checks threads separately", async () => {
    const query = mockThreads();
    const details = await env.service.getPrDetails("p-gh:1", { reviewThreads: false });
    expect(details).not.toHaveProperty("unresolvedReviewThreads");
    expect(query).not.toHaveBeenCalled();
  });

  it("blocks a direct merge on open conversations and rechecks after resolution", async () => {
    const query = mockThreads();
    await expect(
      env.service.mergePr("p-gh:1", { method: "squash", sha: HEAD }),
    ).rejects.toMatchObject({
      status: 409,
      code: "review_conversations_blocked",
      message: expect.stringContaining(URL),
    });
    expect(env.gh.requests.some((request) => request.path.endsWith("/merge"))).toBe(false);
    query.mockResolvedValue(threadPage(true));
    await expect(env.service.mergePr("p-gh:1", { method: "squash" })).resolves.toMatchObject({
      merged: true,
    });
    expect(env.gh.requests.find((request) => request.path.endsWith("/merge"))?.body).toMatchObject({
      sha: HEAD,
    });
  });

  it("fails closed if the thread read is unavailable or reports a different HEAD", async () => {
    const query = mockThreads().mockRejectedValue(new Error("Forbidden"));
    await expect(
      env.service.mergePr("p-gh:1", { method: "squash", sha: HEAD }),
    ).rejects.toMatchObject({
      status: 409,
      code: "review_conversations_blocked",
      message: expect.stringContaining("Could not verify"),
    });
    query.mockResolvedValue(threadPage(true, "b".repeat(40)));
    await expect(
      env.service.mergePr("p-gh:1", { method: "squash", sha: HEAD }),
    ).rejects.toMatchObject({
      status: 409,
      code: "review_conversations_blocked",
    });
    expect(env.gh.requests.some((request) => request.path.endsWith("/merge"))).toBe(false);
  });
});
