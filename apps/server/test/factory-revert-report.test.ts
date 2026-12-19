import { describe, expect, it, vi } from "vitest";
import { revertMerge } from "../src/services/factory/github-port-revert";
import { revertPrompt } from "../src/services/factory/prompts-revert";
import type { GithubService } from "../src/services/github/github-service";
import { assertVerificationMarkers } from "../src/services/github/verification-report";

const merge = { sha: "7f16bcd5", prNumber: 1479, title: "smoke" };

describe("verification reports on automatic reverts", () => {
  it("never opens a generic API revert in repositories with a verification validator", async () => {
    const createCommit = vi.fn();
    const createRef = vi.fn();
    const createPr = vi.fn();
    const getContent = vi.fn(async () => ({ data: { type: "file" } }));
    const api = {
      rest: {
        repos: { getContent },
        git: {
          getRef: async () => ({ data: { object: { sha: merge.sha } } }),
          createCommit,
          createRef,
        },
        pulls: { create: createPr },
      },
    };
    const service = {
      githubRepo: () => ({ owner: "htgabriel", repo: "FutJa", defaultBranch: "main" }),
      client: { run: (f: (a: typeof api) => unknown) => f(api) },
    } as unknown as GithubService;
    await expect(revertMerge(service, "p", merge)).resolves.toBeNull();
    expect(getContent).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "scripts/git/verificacao.mjs",
        ref: merge.sha,
      }),
    );
    expect(createCommit).not.toHaveBeenCalled();
    expect(createRef).not.toHaveBeenCalled();
    expect(createPr).not.toHaveBeenCalled();
  });

  it("fails closed on an absent or duplicate report block", () => {
    expect(() => assertVerificationMarkers("## Test results\nCI only")).toThrow(/verificacao/);
    const report = "<!-- verificacao:inicio -->\r\nSHA: 7f16bcd5\r\n<!-- verificacao:fim -->";
    expect(() => assertVerificationMarkers(report)).not.toThrow();
    expect(() => assertVerificationMarkers(`${report}\n${report}`)).toThrow(/verificacao/);
  });

  it("instructs the fallback agent to validate actual evidence and report blocked work honestly", () => {
    const prompt = revertPrompt(merge);
    expect(prompt).toContain("node scripts/git/verificacao.mjs --body-file");
    expect(prompt).toContain("Do not open or update the PR");
  });
});
