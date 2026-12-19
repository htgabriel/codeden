import type { StorageRow, WorkspaceAction } from "@codeden/contracts";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Copy, HardDrive, RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useClient } from "@/lib/api";
import { copyWithFeedback } from "@/lib/copy";
import { useSnapshotData } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { useLayoutStore } from "@/stores/layout";
import { SettingsSection, useSettings } from "./settings-ui";

const units = 1024 ** 3;
function bytes(n: number) {
  return n >= units ? `${(n / units).toFixed(2)} GiB` : `${Math.ceil(n / 1024 ** 2)} MiB`;
}
const control = "rounded-lg border bg-background text-xs px-2 h-8";
const titles = {
  pin: "storage.titles.pin",
  unpin: "storage.titles.unpin",
  save: "storage.titles.save",
  "return-box": "storage.titles.returnBox",
  "backup-box": "storage.titles.backupBox",
  release: "storage.titles.release",
  finish: "storage.titles.finish",
  retire: "storage.titles.retire",
  wake: "storage.titles.wake",
  pause: "storage.titles.pause",
  restore: "storage.titles.restore",
} as const;
const reasons = {
  "return-box": "storage.reasons.returnBox",
  release: "storage.reasons.release",
  "backup-box": "storage.reasons.backupBox",
  save: "storage.reasons.save",
  retire: "storage.reasons.retire",
  restore: "storage.reasons.restore",
  wake: "storage.reasons.wake",
  pause: "storage.reasons.pause",
  finish: "storage.reasons.finish",
  pin: "storage.reasons.pin",
  unpin: "storage.reasons.unpin",
} as const;
type Action = WorkspaceAction["action"];
type Plan = { action: Action; rows: StorageRow[] };

import { useTranslation } from "@/lib/i18n";
import { PrivateBoxes } from "./private-boxes";
import { Policy } from "./storage-policy";
export function StorageSettings() {
  const { t } = useTranslation();
  const client = useClient();
  const projects = useSnapshotData((s) => s.projects, []);
  const {
    settings: { worktrees: policy },
  } = useSettings();
  const query = useQuery({
    queryKey: ["storage"],
    queryFn: () => client.storage(),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const [filter, setFilter] = useState("live");
  const [sort, setSort] = useState("size");
  const [scope, setScope] = useState("");
  const [plan, setPlan] = useState<Plan>();
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(30);
  const [result, setResult] = useState("");
  const { data } = query;
  const all = data?.rows ?? [];
  const total = all.reduce((n, s) => n + s.bytes, 0);
  const pct = Math.round((total / (policy.budgetGiB * units)) * 100);
  const name = (s: StorageRow) =>
    projects.find((p) => p.id === s.projectId)?.name ?? t("storage.other");
  const group = (s: StorageRow) => `${name(s)} · ${s.backend}`;
  const visible = all
    .filter(
      (s) =>
        (!scope || group(s) === scope) &&
        (filter === "all" ||
          (filter === "live"
            ? s.state !== "saved"
            : filter === "protected"
              ? ["active", "blocked", "changes"].includes(s.state)
              : s.state === filter)),
    )
    .sort((a, b) =>
      sort === "size"
        ? b.bytes - a.bytes
        : sort === "reason"
          ? a.reason.localeCompare(b.reason)
          : a.lastUsed.localeCompare(b.lastUsed),
    );
  const freeable = visible.filter((s) => s.state === "ready");
  const refresh = () => {
    setPlan(undefined);
    void query.refetch();
  };
  async function apply({ action, rows }: Plan) {
    setBusy(true);
    const errors: string[] = [];
    let done = 0;
    for (const row of rows) {
      try {
        const r = await client.workspaceAction({ sessionId: row.sessionId, action });
        if (!r.ok) errors.push(`${row.title} · ${r.message}`);
        else done++;
      } catch (e) {
        errors.push(`${row.title} · ${String(e)}`);
      }
    }
    setBusy(false);
    refresh();
    const msg = t("storage.completed", { title: t(titles[action]), done, total: rows.length });
    setResult([msg, ...errors].join("\n"));
    if (errors.length) toast.error(errors[0]);
    else toast.success(msg);
  }
  return (
    <>
      <SettingsSection title={t("storage.title")} description={t("storage.description")}>
        <div className="space-y-3 p-4">
          <div className="flex items-center gap-2 text-sm">
            <HardDrive size={16} />
            <strong>
              {data
                ? t("storage.usedOf", { used: bytes(total), budget: policy.budgetGiB })
                : t("storage.measuring")}
            </strong>
            <span className="ml-auto text-xs text-muted-foreground">
              {data && t("storage.free", { size: bytes(data.freeBytes) })}
            </span>
            <Button
              size="icon"
              variant="ghost"
              aria-label={t("storage.refresh")}
              onClick={refresh}
              disabled={query.isFetching || busy}
            >
              <RefreshCw className={cn("size-4", query.isFetching && "animate-spin")} />
            </Button>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className={cn("h-full rounded-full", pct >= 80 ? "bg-amber-500" : "bg-primary")}
              style={{ width: `${Math.min(100, pct)}%` }}
            />
          </div>
          {data && (
            <div className="space-y-1 text-xs text-muted-foreground">
              {(pct >= 80 || data.freeBytes < policy.reserveGiB * units) && (
                <p className="text-amber-600">{t("storage.low")}</p>
              )}
              <p>{t("storage.logical")}</p>
              <p>
                {t("storage.breakdown", {
                  history: bytes(data.databaseBytes),
                  artifacts: bytes(data.artifactBytes),
                  trash: bytes(data.trashBytes),
                  backups: bytes(data.backupBytes ?? 0),
                })}
              </p>
              <p>{t("storage.refs", { branches: data.branches, checkpoints: data.checkpoints })}</p>
              {data.usage.map((u) => (
                <p key={u.backend}>
                  {t("storage.usage.minutes", {
                    backend: u.backend,
                    minutes: Math.round(u.activeMinutes),
                  })}
                  {u.backend === "upstash-box" &&
                    (policy.hourlyUsd
                      ? t("storage.usage.estimated", { usd: u.estimatedUsd.toFixed(2) })
                      : t("storage.usage.noRate"))}
                  {u.observedCpuSeconds !== undefined &&
                    t("storage.usage.cpu", { seconds: u.observedCpuSeconds.toFixed(1) })}
                  {u.observedUsd !== undefined &&
                    t("storage.usage.observed", { usd: u.observedUsd.toFixed(4) })}
                  {u.incomplete && t("storage.usage.incomplete")}
                </p>
              ))}
              {data.boxes && (
                <p>
                  {t("storage.boxes.current", { count: data.boxes.count })}{" "}
                  {data.boxes.cpuSeconds === undefined
                    ? t("storage.boxes.cpuNone")
                    : t("storage.boxes.cpu", { seconds: data.boxes.cpuSeconds.toFixed(1) })}{" "}
                  ·{" "}
                  {data.boxes.computeUsd === undefined
                    ? t("storage.boxes.costNone")
                    : t("storage.boxes.cost", { usd: data.boxes.computeUsd.toFixed(4) })}
                </p>
              )}
              {!!data.unknown.length && (
                <details>
                  <summary>{t("storage.unknown", { count: data.unknown.length })}</summary>
                  {data.unknown.map((p) => (
                    <p className="break-all" key={p}>
                      {p}
                    </p>
                  ))}
                </details>
              )}
            </div>
          )}
          {query.error && <p role="alert">{query.error.message}</p>}
        </div>
        <div className="flex flex-wrap gap-2 p-3">
          <select
            className={cn(control, "max-w-full")}
            value={scope}
            aria-label={t("storage.aria.scope")}
            onChange={(e) => setScope(e.target.value)}
          >
            <option value="">{t("storage.filter.allProjects")}</option>
            {[...new Set(all.map(group))].sort().map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
          <select
            className={control}
            value={filter}
            aria-label={t("storage.aria.state")}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="live">{t("storage.filter.live")}</option>
            <option value="ready">{t("storage.filter.ready")}</option>
            <option value="protected">{t("storage.filter.protected")}</option>
            <option value="saved">{t("storage.filter.saved")}</option>
            <option value="all">{t("storage.filter.all")}</option>
          </select>
          <select
            className={control}
            value={sort}
            aria-label={t("storage.aria.sort")}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="size">{t("storage.filter.size")}</option>
            <option value="time">{t("storage.filter.time")}</option>
            <option value="reason">{t("storage.filter.reason")}</option>
          </select>
          <Button
            size="sm"
            disabled={!freeable.length || busy}
            onClick={() => setPlan({ rows: freeable, action: "release" })}
          >
            {t("storage.freeVerified", { count: freeable.length })}
          </Button>
        </div>
        {result && (
          <p role="status" className="whitespace-pre-wrap p-4 text-xs">
            {result}
          </p>
        )}
        {data && !visible.length && (
          <p className="p-4 text-sm text-muted-foreground">{t("storage.noMatch")}</p>
        )}
        {visible.slice(0, limit).map((row) => (
          <Workspace
            key={row.sessionId}
            row={row}
            pooled={
              !!data?.accounts?.some(
                (a) =>
                  a.sessionId === row.sessionId &&
                  a.purpose !== "dedicated" &&
                  a.state === "leased",
              )
            }
            group={group(row)}
            disabled={busy}
            choose={(action) => setPlan({ action, rows: [row] })}
          />
        ))}
        {visible.length > limit && (
          <Button className="m-3" variant="outline" onClick={() => setLimit(limit + 30)}>
            {t("storage.showMore")}
          </Button>
        )}
      </SettingsSection>
      <PrivateBoxes accounts={data?.accounts ?? []} refresh={refresh} />
      {!!data?.recentReleases?.length && (
        <SettingsSection
          title={t("storage.recent.title")}
          description={t("storage.recent.description")}
        >
          {data.recentReleases.map((row) => (
            <div key={row.sessionId} className="flex flex-wrap items-center gap-2 p-3 text-xs">
              <Link
                className="mr-auto truncate hover:underline"
                to="/sessions/$sessionId"
                params={{ sessionId: row.sessionId }}
              >
                {row.title}
              </Link>
              <span className="text-muted-foreground">
                {row.backedUp ? t("storage.recent.backup") : ""}
                {new Date(row.at).toLocaleString()}
              </span>
            </div>
          ))}
        </SettingsSection>
      )}
      <Policy />
      {plan && (
        <Preview
          plan={plan}
          busy={busy}
          close={() => setPlan(undefined)}
          apply={() => void apply(plan)}
        />
      )}
    </>
  );
}
function Workspace({
  row: r,
  pooled,
  group,
  choose,
  disabled,
}: {
  row: StorageRow;
  pooled: boolean;
  group: string;
  disabled: boolean;
  choose: (action: Action) => void;
}) {
  const { t } = useTranslation();
  const actions: Action[] = [r.pinned ? "unpin" : "pin"];
  if (!r.pinned) {
    if (r.state === "ready") actions.unshift("release");
    if (r.state === "changes") actions.unshift("save");
    if (r.state === "saved") {
      actions.unshift("restore");
      if (r.retirable) actions.push("retire");
    }
    if (r.backend === "upstash-box" && r.state === "retained" && r.branch)
      actions.unshift("backup-box");
    if (pooled && r.state === "retained" && r.branch) actions.unshift("return-box");
    if (r.backend !== "local" && (r.state === "paused" || r.state === "retained"))
      actions.unshift(r.state === "paused" ? "wake" : "pause");
  }
  return (
    <div className="space-y-2 p-4 text-xs">
      <div className="flex items-baseline justify-between gap-3">
        <Link
          to="/sessions/$sessionId"
          params={{ sessionId: r.sessionId }}
          className="truncate text-sm font-medium hover:underline"
        >
          {r.title}
        </Link>
        <span className="shrink-0 font-mono">
          {r.state === "saved"
            ? t("storage.filter.saved")
            : r.backend === "local"
              ? bytes(r.bytes)
              : r.backend}
        </span>
      </div>
      <div className="break-all text-muted-foreground">
        {group} · {r.branch ?? t("storage.row.noBranch")}{" "}
        {r.branch && (
          <button
            type="button"
            title={t("storage.row.copyBranch")}
            onClick={() => void copyWithFeedback(r.branch ?? "", t("storage.row.branchCopied"))}
          >
            <Copy className="size-3" />
          </button>
        )}
      </div>
      <div className="text-muted-foreground">
        {r.login ? (
          <div className="my-2 space-y-2 rounded-lg border bg-muted/40 p-3">
            <strong className="text-foreground">
              {t("storage.row.signIn", { name: r.login.name })}
            </strong>
            <p>{t("storage.row.signInHelp")}</p>
            <code className="block select-all break-all">{r.login.command}</code>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void copyWithFeedback(r.login?.command ?? "", t("storage.row.commandCopied"))
              }
            >
              {t("storage.row.copyCommand")}
            </Button>
          </div>
        ) : (
          r.reason
        )}{" "}
        · {new Date(r.lastUsed).toLocaleString()}
        {r.recovery && ` · ${r.recovery.head.slice(0, 10)}`}
        {r.state === "ready" &&
          r.dueAt &&
          t("storage.row.eligible", { at: new Date(r.dueAt).toLocaleString() })}
        {!!r.attempts?.length && (
          <details className="mt-2">
            <summary className="cursor-pointer">{t("storage.row.history")}</summary>
            {r.attempts.map((a) => (
              <p key={a.at} className="mt-1 break-all">
                {new Date(a.at).toLocaleString()} · {a.result}
              </p>
            ))}
          </details>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {actions.map((a) => (
          <Button size="sm" variant="outline" key={a} disabled={disabled} onClick={() => choose(a)}>
            {t(titles[a])}
          </Button>
        ))}
        {r.state !== "saved" && r.backend === "local" && (
          <Link
            to="/sessions/$sessionId"
            params={{ sessionId: r.sessionId }}
            className="px-1 font-medium hover:underline"
            onClick={() => useLayoutStore.getState().openRightTab("diff")}
          >
            {t("storage.row.inspect")}
          </Link>
        )}
        <button
          type="button"
          className="text-muted-foreground hover:underline"
          onClick={() => void copyWithFeedback(r.path, t("storage.row.pathCopied"))}
        >
          {t("storage.row.copyPath")}
        </button>
      </div>
    </div>
  );
}
function Preview({
  plan,
  apply,
  close,
  busy,
}: {
  plan: Plan;
  apply: () => void;
  close: () => void;
  busy: boolean;
}) {
  const { t } = useTranslation();
  return (
    <dialog
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      className="m-auto max-h-[80vh] w-[min(90vw,32rem)] space-y-4 rounded-2xl border bg-card p-5 text-card-foreground shadow-xl backdrop:bg-black/45"
    >
      <h2 className="text-base font-semibold">
        {t(titles[plan.action])} · {plan.rows.length}
      </h2>
      <p className="text-sm text-muted-foreground">
        {plan.action === "restore" && plan.rows[0]?.backend === "upstash-box"
          ? t("storage.preview.restoreBox")
          : t(reasons[plan.action])}
      </p>
      <ul className="max-h-[34vh] space-y-2 overflow-y-auto text-xs">
        {plan.rows.map((r) => (
          <li key={r.sessionId}>
            <strong>{r.title}</strong>
            <p className="break-all text-muted-foreground">
              {r.path} · {r.reason}
            </p>
          </li>
        ))}
      </ul>
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={close}>
          {t("storage.preview.cancel")}
        </Button>
        <Button
          variant={plan.action === "backup-box" ? "destructive" : "default"}
          disabled={busy}
          onClick={apply}
        >
          {busy ? t("storage.preview.working") : t(titles[plan.action])}
        </Button>
      </div>
    </dialog>
  );
}
