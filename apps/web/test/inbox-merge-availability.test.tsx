import type { GithubPrDetails } from "@codeden/contracts";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { inboxMergeBlocker } from "@/components/inbox/inbox-actions";
import { createMockClient } from "@/lib/api/mock";
import { mockPrs } from "@/lib/api/mock/fixtures/github";
import { InboxPage } from "@/routes/inbox";
import { renderWithClient } from "./utils";

const approved = mockPrs.find((pr) => pr.number === 58);
if (!approved) throw new Error("Missing approved PR fixture");
const clean: GithubPrDetails = { ...approved, mergeState: "clean" };

describe("Inbox merge availability", () => {
  it("does not offer merge for green CI when approval is missing", () => {
    const result = inboxMergeBlocker({
      ...clean,
      reviewDecision: "review_required",
      mergeState: "blocked",
    });
    expect(result).toBe("awaitReview");
  });

  it("explains conflicts before review and handles unknown repository rules", () => {
    expect(
      inboxMergeBlocker({ ...clean, reviewDecision: "review_required", mergeable: "conflicting" }),
    ).toBe("fixConflicts");
    expect(inboxMergeBlocker({ ...clean, mergeState: "blocked" })).toBe("repoRules");
  });

  it("does not trust GitHub's clean rollup over the server's current-head formal gates", () => {
    expect(
      inboxMergeBlocker({
        ...clean,
        formalMergeBlocker: "Waiting for formal GitHub approval on the current commit",
      }),
    ).toBe("repoRules");
  });

  it("waits for a known merge state and allows an approved clean PR", () => {
    expect(inboxMergeBlocker(undefined)).toBe("checkingMerge");
    expect(inboxMergeBlocker({ ...clean, mergeState: "unknown" })).toBe("checkingMerge");
    expect(inboxMergeBlocker(clean)).toBeNull();
  });
  it("keeps the rendered merge button disabled and shows the blocker", async () => {
    const client = createMockClient();
    vi.spyOn(client.github, "pr").mockResolvedValue({
      ...clean,
      reviewDecision: "review_required",
      mergeState: "blocked",
    });
    const merge = vi.spyOn(client.github, "merge");
    renderWithClient(<InboxPage />, client, { withRouter: true });
    await screen.findByText(/GitHub is waiting for an approving review/);
    const card = document.getElementById("inbox-item-ib-pr");
    if (!card) throw new Error("Missing PR card");
    const button = within(card).getByRole("button", { name: "Merge" });
    expect(button).toHaveProperty("disabled", true);
    fireEvent.click(button);
    expect(merge).not.toHaveBeenCalled();
  });

  it("sends the SHA for the approved version shown on the card", async () => {
    const client = createMockClient();
    vi.spyOn(client.github, "pr").mockResolvedValue(clean);
    const merge = vi
      .spyOn(client.github, "merge")
      .mockResolvedValue({ merged: true, sha: "merged" });
    renderWithClient(<InboxPage />, client, { withRouter: true });
    await screen.findByText(/GitHub allows merging this version/);
    const card = document.getElementById("inbox-item-ib-pr");
    if (!card) throw new Error("Missing PR card");
    fireEvent.click(within(card).getByRole("button", { name: "Merge" }));
    await waitFor(() =>
      expect(merge).toHaveBeenCalledWith("p-storefront:58", {
        method: "squash",
        sha: clean.headSha,
      }),
    );
  });
});

it("blocks an approved PR while GitHub review threads remain open or cannot be checked", () => {
  const threads = [
    { path: "src/faq.tsx", line: 42, url: "https://github.com/acme/app/pull/58#discussion_r123" },
  ];
  expect(inboxMergeBlocker({ ...clean, unresolvedReviewThreads: threads })).toBe(
    "openReviewThreads",
  );
  expect(inboxMergeBlocker({ ...clean, unresolvedReviewThreads: null })).toBe(
    "reviewThreadsUnavailable",
  );
  expect(inboxMergeBlocker({ ...clean, unresolvedReviewThreads: [] })).toBeNull();
});

it("shows the unresolved conversation, links only to the PR, and disables merge", async () => {
  const client = createMockClient();
  const safe = new URL(clean.url);
  safe.hash = "discussion_r123";
  vi.spyOn(client.github, "pr").mockResolvedValue({
    ...clean,
    unresolvedReviewThreads: [
      { path: "src/faq.tsx", line: 42, url: safe.href },
      { path: "src/nope.tsx", line: null, url: "https://example.com/not-this-pr#discussion_r456" },
    ],
  });
  const merge = vi.spyOn(client.github, "merge");
  renderWithClient(<InboxPage />, client, { withRouter: true });
  await screen.findByText(/GitHub has unresolved review conversations/);
  const card = document.getElementById("inbox-item-ib-pr");
  if (!card) throw new Error("Missing PR card");
  expect(within(card).getByRole("link", { name: "src/faq.tsx:42" }).getAttribute("href")).toBe(
    safe.href,
  );
  expect(within(card).queryByRole("link", { name: "src/nope.tsx" })).toBeNull();
  const button = within(card).getByRole("button", { name: "Merge" });
  expect(button).toHaveProperty("disabled", true);
  fireEvent.click(button);
  expect(merge).not.toHaveBeenCalled();
});
