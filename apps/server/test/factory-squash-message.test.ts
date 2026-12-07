import { describe, expect, it, vi } from "vitest";
import { GithubFactoryPort } from "../src/services/factory/github-port";
import type { GithubService } from "../src/services/github/github-service";

describe("factory squash commit", () => {
  it("sends an explicit message and pins the reviewed head", async () => {
    const mergePr = vi.fn();
    const port = new GithubFactoryPort({ mergePr } as unknown as GithubService);
    await port.merge("project", 1403, { sha: "reviewed-head", title: "Fix standings (#1403)" });

    expect(mergePr).toHaveBeenCalledExactlyOnceWith("project:1403", {
      method: "squash",
      sha: "reviewed-head",
      commitTitle: "Fix standings (#1403)",
      commitMessage: "Squashed pull request #1403.",
    });
  });
});
