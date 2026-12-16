import { Link } from "@tanstack/react-router";
import { Camera, ExternalLink, Monitor, Radio } from "lucide-react";
import { type RefObject, useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useClient } from "@/lib/api";
import { ACTION_LABEL } from "@/lib/browser-action";
import { useTranslation } from "@/lib/i18n";
import type { SceneAgent } from "../scene/agents";
import type { FloorStage } from "./stage";
import { type Capture, usePreview, usePreviewFeed } from "./use-preview";

type Preview = ReturnType<typeof usePreview>;
type Stage = RefObject<FloorStage | null>;

const date = (at: string) =>
  new Date(at).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const caption = (s: Capture) => (s.issueNumber ? `#${s.issueNumber} · ${s.title}` : s.title);

/** Keep the 3D screen and the enlarged viewer on the same browser subscription. */
export function AppPreview({
  projectId,
  agents,
  live,
  stage,
  open,
  onOpenChange,
}: {
  projectId: string;
  agents: readonly SceneAgent[];
  live: ReadonlySet<string>;
  stage: Stage;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const preview = usePreview(projectId, agents, live);
  const { sessionId, shot } = preview;
  const id = sessionId ?? shot?.sessionId;
  const title = sessionId ? preview.sources.get(sessionId) : shot ? caption(shot) : undefined;
  return (
    <>
      <button
        type="button"
        onClick={() => onOpenChange(true)}
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium hover:bg-accent"
        aria-haspopup="dialog"
        title={title ?? t("extra.floorPreview.follow")}
      >
        <Monitor className="size-4 text-primary" /> {t("extra.floorPreview.appPreview")}
        {sessionId && <span className="sr-only">{t("extra.floorPreview.live")}</span>}
      </button>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <PreviewSurface stage={stage} preview={preview} open={open} title={title} id={id} />
      </Dialog>
    </>
  );
}

function PreviewSurface({
  stage,
  preview,
  open,
  title,
  id,
}: {
  stage: Stage;
  preview: Preview;
  open: boolean;
  title?: string;
  id?: string;
}) {
  const { t } = useTranslation();
  const { sessionId, shot, visible } = preview;
  const { frame, action, failed } = usePreviewFeed(sessionId, shot, visible);
  const [broken, setBroken] = useState(false);
  const label = sessionId
    ? t("extra.floorPreview.live")
    : shot
      ? t("extra.floorPreview.screenshot")
      : t("extra.floorPreview.appPreview");
  const waiting =
    failed || broken || (!sessionId && preview.failed)
      ? t("extra.floorPreview.unavailable")
      : sessionId
        ? t("extra.floorPreview.frame")
        : preview.busy
          ? t("extra.floorPreview.looking")
          : t("extra.floorPreview.session");
  const empty = !frame || broken;
  useEffect(() => {
    if (empty) stage.current?.setPreview(null);
  }, [stage, empty]);
  return (
    <>
      {frame && (
        <img
          className="hidden"
          crossOrigin="use-credentials"
          alt=""
          src={frame}
          onLoad={(e) => {
            setBroken(false);
            stage.current?.setPreview(e.currentTarget, sessionId ? "LIVE" : "CAPTURE", title);
          }}
          onError={() => setBroken(true)}
        />
      )}
      {open && (
        <DialogContent className="flex h-[92dvh] w-[96vw] max-w-[96vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(94vw,96rem)]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3 pr-12">
            <DialogTitle className="flex items-center gap-2 text-sm">
              <Monitor className="size-4 text-primary" />
              {t("extra.floorPreview.appPreview")}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {t("extra.floorPreview.description")}
            </DialogDescription>
            <SourcePicker preview={preview} />
            {id && (
              <Link
                to="/sessions/$sessionId"
                params={{ sessionId: id }}
                className="ml-auto flex items-center gap-1.5 text-xs hover:text-primary"
              >
                {t("extra.floorPreview.openSession")} <ExternalLink className="size-3.5" />
              </Link>
            )}
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center bg-black/90">
            {frame && !broken ? (
              <img className="size-full object-contain" alt={title ?? label} src={frame} />
            ) : (
              <div className="max-w-sm space-y-2 px-5 text-center text-sm text-white">
                <Monitor className="mx-auto mb-4 size-8 opacity-60" />
                <p>{waiting}</p>
                <p className="text-xs leading-relaxed text-white/65">
                  {t("extra.floorPreview.empty")}
                </p>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 border-y bg-muted/30 px-4 py-2.5 text-xs">
            {sessionId ? (
              <Radio className="size-4 shrink-0 text-status-running" />
            ) : (
              <Camera className="size-4 shrink-0 text-muted-foreground" />
            )}
            <strong className="shrink-0 font-medium">{label}</strong>
            <span className="truncate text-muted-foreground">{title}</span>
            <span className="ml-auto shrink-0">
              {shot ? date(shot.createdAt) : action && ACTION_LABEL[action]}
            </span>
          </div>
          <History preview={preview} />
        </DialogContent>
      )}
    </>
  );
}

function SourcePicker({ preview: p }: { preview: Preview }) {
  const { t } = useTranslation();
  return (
    <select
      aria-label={t("extra.floorPreview.source")}
      value={p.pinned ?? (p.saved ? "saved" : "")}
      className="h-8 max-w-[min(55vw,22rem)] truncate rounded-md border bg-background px-2 text-xs"
      onChange={(e) => p.choose(e.target.value ? { sessionId: e.target.value } : null)}
    >
      <option value="">{t("extra.floorPreview.followActivity")}</option>
      {p.opened.map((id) => (
        <option key={id} value={id}>
          {p.sources.get(id)}
        </option>
      ))}
      {p.saved && (
        <option value="saved" disabled>
          {t("extra.floorPreview.saved")}
        </option>
      )}
    </select>
  );
}

function History({ preview: p }: { preview: Preview }) {
  const { t } = useTranslation();
  const client = useClient();
  if (!p.shots.length) return null;
  return (
    <div className="flex shrink-0 items-stretch gap-2 overflow-x-auto px-4 py-3">
      <button
        type="button"
        onClick={() => p.choose(null)}
        aria-pressed={!p.pinned && !p.saved}
        className="flex w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border text-xs hover:bg-muted aria-pressed:border-primary"
      >
        <Radio className="size-4" /> {t("extra.floorPreview.followActivity")}
      </button>
      {p.shots.map((shot) => (
        <button
          type="button"
          key={shot.artifactId}
          title={caption(shot)}
          aria-pressed={p.shot?.artifactId === shot.artifactId}
          onClick={() => p.choose({ shot })}
          className="w-32 shrink-0 rounded-lg border border-border p-1 text-left hover:bg-muted aria-pressed:border-primary"
        >
          <img
            loading="lazy"
            alt={caption(shot)}
            src={client.artifactUrl(shot.artifactId)}
            className="h-14 w-full rounded bg-black/70 object-contain"
          />
          <span className="block truncate px-1 pt-1 text-2xs text-muted-foreground">
            {date(shot.createdAt)}
          </span>
        </button>
      ))}
    </div>
  );
}
