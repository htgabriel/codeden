import { describe, expect, it, vi } from "vitest";
import {
  type RequestedPr,
  RequestedReview,
  type ReviewFile,
} from "../src/services/automations/requested-review";

const head = "a".repeat(40);
const base = "b".repeat(40);
const pr: RequestedPr = { projectId: "futja", number: 42, head };
const verdict = {
  verdict: "approve",
  summary: "Checked the changed conditional and its regression test.",
  vision: { aligned: true },
  tests: { adequate: true },
  security: { concerns: [] },
};
function setup() {
  const current = {
    open: true,
    draft: false,
    head,
    base,
    author: "implementer",
    sameRepo: true,
    reviewers: ["HTGabriel-reviewer"],
    changedFiles: 1,
  };
  const loadPr = vi.fn(async () => current);
  const compare = vi.fn(
    async (): Promise<ReviewFile[]> => [
      { path: "src/file.ts", additions: 1, deletions: 1, patch: "@@ -1 +1 @@\n-before\n+after" },
    ],
  );
  const assess = vi.fn(async (_project: string, _source: string) => JSON.stringify(verdict));
  const publish = vi.fn(async () => {});
  const alreadyReviewed = vi.fn(async () => false);
  const owned = vi.fn(() => false);
  const reviewer = new RequestedReview({
    login: () => "htgabriel-reviewer",
    allowed: (project) => project === "futja",
    owned,
    loadPr,
    compare,
    loadPng: async (sha) => String(sha.number),
    assess,
    publish,
    alreadyReviewed,
  });
  return { reviewer, current, loadPr, owned, compare, assess, publish, alreadyReviewed };
}

describe("PR review requested", () => {
  it("reviews 19 screen pairs and the manifest once, preserving a later blocker", async () => {
    const { current, compare, assess, reviewer, publish } = setup();
    const files: ReviewFile[] = [
      {
        path: "design/tools/figma/arquivo.json",
        patch: "@@ -0,0 +1 @@\n+{}",
        additions: 1,
        deletions: 0,
      },
    ];
    for (let i = 0; i < 19; i++) {
      const path = `design/screens/s${i}`;
      files.push(
        {
          path: `${path}.json`,
          patch: `@@ -0,0 +1 @@\n+${"x".repeat(17000)}`,
          additions: 1,
          deletions: 0,
        },
        { path: `${path}.png`, patch: null, pngSha: head, additions: 0, deletions: 0 },
      );
    }
    current.changedFiles = files.length;
    compare.mockResolvedValue(files);
    assess
      .mockResolvedValueOnce(JSON.stringify(verdict))
      .mockResolvedValueOnce(
        JSON.stringify({ ...verdict, verdict: "request_changes", summary: "Incorrect label" }),
      );
    expect(await reviewer.request(pr, current.reviewers)).toBe("published");
    expect(assess.mock.calls.flatMap(([, prompt]) => JSON.parse(prompt).screens)).toHaveLength(19);
    expect(assess.mock.calls.every(([, prompt]) => prompt.length <= 60000)).toBe(true);
    expect(publish).toHaveBeenCalledOnce();
    expect(publish).toHaveBeenCalledWith(
      pr,
      base,
      expect.objectContaining({
        verdict: "request_changes",
        summary: expect.stringContaining("Incorrect label"),
      }),
      false,
    );
    assess.mockResolvedValueOnce(JSON.stringify(verdict)).mockResolvedValueOnce("null");
    expect(await reviewer.request(pr, current.reviewers)).toBe("no_verdict");
    files[0] = { ...(files[0] as ReviewFile), path: "src/extra.ts" };
    await expect(reviewer.request(pr, current.reviewers)).rejects.toThrow(/mixed/);
    expect(publish).toHaveBeenCalledOnce();
  });
  it("filters the requested reviewer, not the author, and folds case", async () => {
    const { reviewer, assess, publish } = setup();
    expect(await reviewer.request(pr, ["htgabriel-reviewer-alt"])).toBe("ignored");
    expect(await reviewer.request({ ...pr, projectId: "other" }, ["htgabriel-reviewer"])).toBe(
      "ignored",
    );
    expect(await reviewer.request(pr, ["HTGabriel-Reviewer"])).toBe("published");
    expect(assess).toHaveBeenCalledOnce();
    expect(publish).toHaveBeenCalledWith(pr, base, expect.objectContaining(verdict), false);
  });

  it("keeps a single review through overlapping and replayed requests", async () => {
    const { reviewer, publish, alreadyReviewed } = setup();
    expect(
      await Promise.all([
        reviewer.request(pr, ["htgabriel-reviewer"]),
        reviewer.request(pr, ["htgabriel-reviewer"]),
      ]),
    ).toEqual(["published", "ignored"]);
    alreadyReviewed.mockResolvedValue(true);
    expect(await reviewer.request(pr, ["htgabriel-reviewer"])).toBe("ignored");
    expect(publish).toHaveBeenCalledOnce();
  });

  it("does not duplicate factory work and reviews an explicitly requested draft", async () => {
    const { reviewer, current, owned, assess } = setup();
    owned.mockReturnValueOnce(true);
    expect(await reviewer.request(pr, ["htgabriel-reviewer"])).toBe("ignored");
    current.draft = true;
    expect(await reviewer.request(pr, ["htgabriel-reviewer"])).toBe("published");
    expect(reviewer.status(pr.projectId)).toEqual([
      expect.objectContaining({ number: 42, head, state: "published" }),
    ]);
    expect(assess).toHaveBeenCalledOnce();
  });

  it("reports running before a verdict and clears it on failure", async () => {
    const { reviewer, assess } = setup();
    assess.mockImplementation(async () => {
      expect(reviewer.status(pr.projectId)).toEqual([
        expect.objectContaining({ number: 42, head, state: "running" }),
      ]);
      expect(reviewer.status("another-project")).toEqual([]);
      throw new Error("provider unavailable");
    });
    await expect(reviewer.request(pr, ["htgabriel-reviewer"])).rejects.toThrow(
      "provider unavailable",
    );
    expect(reviewer.status(pr.projectId)[0]?.state).toBe("failed");
  });

  it.each(["requested reviewer removed", "head moved", "base moved", "draft changed"])(
    "does not publish when %s mid-review",
    async (reason) => {
      const { reviewer, current, assess, publish } = setup();
      assess.mockImplementation(async () => {
        if (reason === "requested reviewer removed") current.reviewers = [];
        if (reason === "head moved") current.head = "c".repeat(40);
        if (reason === "base moved") current.base = "d".repeat(40);
        if (reason === "draft changed") current.draft = true;
        return JSON.stringify(verdict);
      });
      expect(await reviewer.request(pr, ["htgabriel-reviewer"])).toBe("ignored");
      expect(publish).not.toHaveBeenCalled();
    },
  );

  it("accepts one JSON fence and rejects extra prose", async () => {
    const { reviewer, assess, publish } = setup();
    const fence = `\`\`\`json\n${JSON.stringify(verdict)}\n\`\`\``;
    assess.mockResolvedValueOnce(fence);
    expect(await reviewer.request(pr, ["htgabriel-reviewer"])).toBe("published");
    assess.mockResolvedValueOnce(`prose\n${fence}`);
    await expect(reviewer.request(pr, ["htgabriel-reviewer"])).rejects.toThrow(/verdict/i);
    expect(publish).toHaveBeenCalledOnce();
  });

  it("does not publish with missing diff files or a malformed verdict", async () => {
    const { reviewer, compare, assess, publish } = setup();
    compare.mockResolvedValueOnce([]);
    await expect(reviewer.request(pr, ["htgabriel-reviewer"])).rejects.toThrow(/diff/i);
    assess.mockResolvedValueOnce("APPROVED");
    await expect(reviewer.request(pr, ["htgabriel-reviewer"])).rejects.toThrow(/verdict/i);
    expect(publish).not.toHaveBeenCalled();
  });
});
