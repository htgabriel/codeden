import {
  type GithubPrDetails,
  githubPrId,
  type InboxItem,
  inboxRestorable,
} from "@codeden/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ExternalLink, Eye, GitMerge, GitPullRequest, Play, RotateCcw, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { SPOT_CHECKS_ANCHOR } from "@/components/factory/spot-checks";
import { ChecksBadge, ReviewDecisionBadge } from "@/components/github/github-bits";
import { Button } from "@/components/ui/button";
import { useClient } from "@/lib/api";
import { useTranslation } from "@/lib/i18n";
import { platform } from "@/lib/platform";
import { useLayoutStore } from "@/stores/layout";
import { RunFailedActions } from "./run-failed-actions";

const prIdOf = (item: InboxItem) =>
  item.projectId && item.pr ? githubPrId(item.projectId, item.pr.number) : null;

export function inboxMergeBlocker(pr: GithubPrDetails | undefined) {
  if (!pr) return "checkingMerge";
  if (pr.state !== "open") return "prNotOpen";
  if (pr.mergeable === "conflicting" || pr.mergeState === "dirty") return "fixConflicts";
  if (pr.reviewDecision === "changes_requested") return "fixReview";
  if (pr.reviewDecision === "review_required") return "awaitReview";
  if (pr.checks.state === "failure" || pr.mergeState === "unstable") return "fixChecks";
  if (pr.checks.state === "pending") return "awaitChecks";
  if (pr.mergeState === "behind") return "updateBase";
  if (pr.unresolvedReviewThreads === null) return "reviewThreadsUnavailable";
  if (pr.unresolvedReviewThreads?.length) return "openReviewThreads";
  if (pr.mergeState === "blocked") return "repoRules";
  if (!pr.headSha || (pr.mergeState !== "clean" && pr.mergeState !== "has_hooks"))
    return "checkingMerge";
  return null;
}

/** Only link to a review comment on this pull request, not to arbitrary provider URLs. */
function reviewThreadLink(prUrl: string, commentUrl: string | null): string | null {
  if (!commentUrl) return null;
  try {
    const pr = new URL(prUrl);
    const comment = new URL(commentUrl);
    return comment.protocol === "https:" &&
      comment.origin === pr.origin &&
      comment.pathname === pr.pathname &&
      !comment.username &&
      !comment.password &&
      !comment.search &&
      /^#discussion_r\d+$/.test(comment.hash)
      ? comment.href
      : null;
  } catch {
    return null;
  }
}

function useInboxPr(item: InboxItem) {
  const client = useClient();
  const prId = prIdOf(item);
  return useQuery({
    queryKey: ["github", "pr", prId],
    queryFn: () => client.github.pr(prId ?? ""),
    enabled: Boolean(prId) && item.status === "open",
    refetchInterval: 30_000,
  });
}

/** Live checks and review state of a PR in the Inbox. */
export function PrReviewStatus({ item }: { item: InboxItem }) {
  const { t } = useTranslation();
  const { data, isError } = useInboxPr(item);
  const blocker = isError ? "mergeStatusUnavailable" : inboxMergeBlocker(data);
  const threadLocations = new Map<string, { label: string; url: string | null }>();
  for (const thread of data?.unresolvedReviewThreads ?? []) {
    const label = thread.line ? `${thread.path}:${thread.line}` : thread.path;
    const url = reviewThreadLink(data?.url ?? "", thread.url);
    threadLocations.set(url ?? label, { label, url });
  }
  return (
    <div className="mt-2 space-y-2">
      <p className="text-[13px] text-muted-foreground" data-testid="inbox-merge-status">
        {t(`inbox.actions.${blocker ?? "mergeAvailable"}`)}
      </p>
      {threadLocations.size > 0 && (
        <ul className="space-y-1 text-2xs text-muted-foreground">
          {Array.from(threadLocations, ([key, { label, url }]) => (
            <li key={key}>
              {url ? (
                <a href={url} target="_blank" rel="noreferrer" className="underline">
                  {label}
                </a>
              ) : (
                label
              )}
            </li>
          ))}
        </ul>
      )}
      {data && (
        <div className="flex flex-wrap items-center gap-2 text-2xs text-muted-foreground">
          <ChecksBadge checks={data.checks} />
          <ReviewDecisionBadge decision={data.reviewDecision} />
          <span className="text-diff-add">+{data.additions}</span>
          <span className="text-diff-del">−{data.deletions}</span>
          <span>{t("inbox.actions.files", { count: data.files.length })}</span>
          {data.mergeable === "conflicting" && (
            <span className="text-status-failed">{t("inbox.actions.mergeConflicts")}</span>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Reopen a closed item the server can restore (`inboxRestorable`): one the PM resolved as stale
 * (#673), or a bulk dismiss. Nothing for anything else.
 */
export function RestoreButton({ item }: { item: InboxItem }) {
  const { t } = useTranslation();
  const client = useClient();
  const restore = useMutation({
    mutationFn: () => client.restoreInbox([item.id]),
    onError: (e: Error) => toast.error(t("extra.restore.failed"), { description: e.message }),
    onSuccess: (res) =>
      res.restored > 0
        ? toast.success(t("extra.restore.done"))
        : toast.warning(t("extra.restore.changed")),
  });
  if (!inboxRestorable(item)) return null;
  return (
    <Button
      size="xs"
      variant="ghost"
      className="text-muted-foreground"
      onClick={() => restore.mutate()}
      disabled={restore.isPending}
    >
      <Undo2 /> {t("workbench.diff.restore")}
    </Button>
  );
}

/** The in-place answer for non-mirrored inbox items (§11.1); triage has its own card. */
export function InboxActions({ item }: { item: InboxItem }) {
  const { t } = useTranslation();
  const client = useClient();
  const queryClient = useQueryClient();
  const prStatus = useInboxPr(item);
  const canMerge = !prStatus.isError && inboxMergeBlocker(prStatus.data) === null;
  const navigate = useNavigate();
  const openTab = useLayoutStore((s) => s.openRightTab);
  const fail = (e: Error) =>
    toast.error(t("inbox.actions.updateFailed"), { description: e.message });
  const dismiss = useMutation({
    mutationFn: () => client.resolveInbox(item.id, { status: "dismissed" }),
    onError: fail,
    onSuccess: () => toast.success(t("inbox.actions.dismissed")),
  });
  // Changed setup commands (#390): resolving allows them in new worktrees from then on.
  const allowSetup = useMutation({
    mutationFn: () => client.resolveInbox(item.id, { status: "resolved" }),
    onError: fail,
    onSuccess: () => toast.success(t("inbox.actions.setupAllowed")),
  });
  const merge = useMutation({
    mutationFn: async () => {
      const prId = prIdOf(item);
      if (!prId) throw new Error(t("inbox.actions.noPr"));
      const pr = prStatus.data;
      if (!canMerge || !pr?.headSha) throw new Error(t("inbox.actions.checkingMerge"));
      const res = await client.github.merge(prId, { method: "squash", sha: pr.headSha });
      if (!res.merged) throw new Error(t("inbox.actions.notMerged"));
      return res;
    },
    onError: (e) => {
      toast.error(t("inbox.actions.mergeFailed"), { description: e.message });
      void queryClient.invalidateQueries({ queryKey: ["github", "pr", prIdOf(item)] });
    },
    onSuccess: () => {
      toast.success(t("inbox.actions.merged", { number: item.pr?.number ?? "" }));
      void queryClient.invalidateQueries({ queryKey: ["github"] });
    },
  });
  // Archiving again retries the worktree removal; the server resolves the item when it works.
  // A container kept for work it hasn't pushed (#337) can be deleted anyway from here.
  const removeAgain = useMutation({
    mutationFn: async (force: boolean) => {
      if (!item.sessionId) throw new Error(t("inbox.actions.noSession"));
      return client.archiveSession(item.sessionId, { force });
    },
    onError: fail,
    onSuccess: (res) => {
      const { status, message, unpushed } = res.worktree;
      if (status === "removed") {
        toast.success(
          unpushed ? t("inbox.actions.containerDeleted") : t("inbox.actions.worktreeRemoved"),
          {
            description: message ?? undefined,
          },
        );
      } else if (status === "kept_changes" && unpushed) {
        toast.warning(t("inbox.actions.containerKept"), {
          description: [message, t("inbox.actions.deleteAnywayHint")].filter(Boolean).join(". "),
          action: {
            label: t("inbox.actions.deleteAnyway"),
            onClick: () => removeAgain.mutate(true),
          },
          duration: 20_000,
        });
      } else {
        toast.error(t("inbox.actions.removeFailed"), { description: message ?? undefined });
      }
    },
  });
  const busy =
    dismiss.isPending || merge.isPending || removeAgain.isPending || allowSetup.isPending;
  const dismissButton = (
    <Button
      size="sm"
      variant="ghost"
      className="text-muted-foreground"
      onClick={() => dismiss.mutate()}
      disabled={busy}
    >
      {t("inbox.actions.dismiss")}
    </Button>
  );

  switch (item.kind) {
    case "pr_review": {
      const openPr = () => {
        if (item.sessionId) {
          openTab("github");
          void navigate({ to: "/sessions/$sessionId", params: { sessionId: item.sessionId } });
        } else if (item.pr) platform.openExternal(item.pr.url);
      };
      return (
        <>
          <Button size="sm" onClick={() => merge.mutate()} disabled={busy || !canMerge}>
            <GitMerge /> {merge.isPending ? t("inbox.actions.merging") : t("inbox.actions.merge")}
          </Button>
          <Button size="sm" variant="outline" onClick={openPr}>
            <GitPullRequest /> {t("inbox.actions.openPr")}
          </Button>
          {item.pr && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => item.pr && platform.openExternal(item.pr.url)}
            >
              <ExternalLink /> GitHub
            </Button>
          )}
        </>
      );
    }
    case "run_failed":
      return <RunFailedActions item={item} busy={busy} dismissButton={dismissButton} />;
    case "cleanup_failed":
      return (
        <>
          <Button size="sm" onClick={() => removeAgain.mutate(false)} disabled={busy}>
            <RotateCcw />{" "}
            {removeAgain.isPending ? t("inbox.actions.removing") : t("inbox.actions.tryAgain")}
          </Button>
          {dismissButton}
        </>
      );
    case "spot_check":
      // The factory's merges set aside for a person's look: the factory panel lists them, and
      // the page opens scrolled to that list.
      return (
        <>
          {item.projectId && (
            <Button
              size="sm"
              onClick={() =>
                void navigate({
                  to: "/projects/$projectId",
                  params: { projectId: item.projectId as string },
                  hash: SPOT_CHECKS_ANCHOR,
                })
              }
            >
              <Eye /> {t("inbox.actions.openSpotChecks")}
            </Button>
          )}
          {dismissButton}
        </>
      );
    case "setup_change":
      return (
        <>
          <Button size="sm" onClick={() => allowSetup.mutate()} disabled={busy}>
            <Play />{" "}
            {allowSetup.isPending ? t("inbox.actions.allowing") : t("inbox.actions.runThem")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => dismiss.mutate()} disabled={busy}>
            {t("inbox.actions.dontRun")}
          </Button>
        </>
      );
    case "automation_result":
    case "message":
      return dismissButton;
    default:
      return null;
  }
}
