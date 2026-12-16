import { isFactoryMode } from "@codeden/contracts";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  Bot,
  Brain,
  FileText,
  FolderGit2,
  GitBranch,
  MessageSquarePlus,
  MonitorPlay,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { AutomationsPanel } from "@/components/automations/automations-panel";
import { SectionLabel } from "@/components/common/bits";
import { IconAction } from "@/components/common/icon-action";
import { FactoryPanel } from "@/components/factory/factory-panel";
import { ProjectMode } from "@/components/factory/project-mode";
import { ProjectGithub } from "@/components/github/project-github";
import { ArchivedSessionsList, SessionsList } from "@/components/project/lists";
import { NowNext } from "@/components/project/now-next";
import { ProjectExecution } from "@/components/project/project-execution";
import { ProjectSettings } from "@/components/project/project-settings";
import { ProjectTile } from "@/components/shell/sidebar/project-group";
import { Button } from "@/components/ui/button";
import { ProjectSpendCard } from "@/components/usage/project-spend-card";
import { useTranslation } from "@/lib/i18n";
import { useProjectStatus } from "@/lib/orchestration";
import { useSnapshot } from "@/lib/queries";
import { activeSessions, type SessionView, sessionCounts } from "@/lib/session-filter";
import { cn } from "@/lib/utils";
import { PageHeader } from "./page-header";

export type ProjectTab = "overview" | "github" | "settings";

const TAB_LABELS = {
  overview: "project.page.tabs.overview",
  github: "project.page.tabs.github",
  settings: "project.page.tabs.settings",
} as const satisfies Record<ProjectTab, string>;

type ProjectSearch = { tab?: ProjectTab; archived?: boolean };

/** Project home: factory panel, Now / Next, sessions and automations, and GitHub (§8.4, §9). */
export function ProjectPage({
  projectId,
  tab,
  sessionView = "active",
}: {
  projectId: string;
  tab: ProjectTab;
  /** Active sessions, or the archived ones (the sidebar's "N archived" row opens these). */
  sessionView?: SessionView;
}) {
  const { t } = useTranslation();
  const { data } = useSnapshot();
  const navigate = useNavigate();
  const { work } = useProjectStatus(projectId);
  const sessionsRef = useRef<HTMLElement>(null);
  const showArchived = sessionView === "archived";
  useEffect(() => {
    if (showArchived) sessionsRef.current?.scrollIntoView({ block: "start" });
  }, [showArchived]);
  const project = data?.projects.find((p) => p.id === projectId);
  if (!data || !project) return null;
  const counts = sessionCounts(data, projectId);
  const active = activeSessions(data.sessions, projectId);
  const factory = isFactoryMode(project.autonomyMode);
  const titleOf = (id: string | null) => data.sessions.find((s) => s.id === id)?.title ?? null;
  const go = (search: ProjectSearch) =>
    void navigate({ to: "/projects/$projectId", params: { projectId }, search, replace: true });
  const tabSearch: ProjectSearch = {
    ...(tab === "overview" ? {} : { tab }),
    ...(showArchived ? { archived: true } : {}),
  };

  return (
    <>
      <PageHeader
        icon={<ProjectTile project={project} className="size-5 text-2xs" />}
        title={project.name}
        meta={
          <span className="flex items-center gap-2">
            {project.kind === "github" ? (
              <span className="flex items-center gap-1" data-testid="project-github-repo">
                <GitBranch className="size-3" /> {project.github.owner}/{project.github.repo}
                {project.remoteWarning && (
                  <button
                    type="button"
                    onClick={() => go({ tab: "github" })}
                    title={t("project.page.remoteWarningTitle")}
                    aria-label={t("project.page.remoteMissing")}
                    className="text-status-waiting"
                  >
                    <AlertTriangle className="size-3" />
                  </button>
                )}
              </span>
            ) : (
              <span className="flex items-center gap-1">
                <FolderGit2 className="size-3" /> {t("project.page.localFolder")}
              </span>
            )}
          </span>
        }
        actions={
          <>
            {factory && (
              <IconAction
                label={t("project.factoryActions.factoryView")}
                hint={t("extra.project.factoryViewHint")}
                asChild
              >
                <Link to="/projects/$projectId/factory/view" params={{ projectId }}>
                  <MonitorPlay />
                </Link>
              </IconAction>
            )}
            <IconAction
              label={t("workbench.loaded.memory")}
              hint={t("extra.project.memoryHint")}
              asChild
            >
              <Link to="/projects/$projectId/memory" params={{ projectId }}>
                <Brain />
              </Link>
            </IconAction>
            <IconAction
              label={t("project.page.vision")}
              hint={t("extra.project.visionHint")}
              asChild
            >
              <Link to="/projects/$projectId/vision" params={{ projectId }}>
                <FileText />
              </Link>
            </IconAction>
            <IconAction label={t("project.page.talkToPm")} asChild>
              <Link to="/projects/$projectId/pm" params={{ projectId }}>
                <Bot />
              </Link>
            </IconAction>
            <Button size="sm" asChild>
              <Link to="/projects/$projectId/new" params={{ projectId }}>
                <MessageSquarePlus /> {t("project.page.newSession")}
              </Link>
            </Button>
          </>
        }
      />
      <div
        className="flex h-10 shrink-0 items-end gap-4 border-b border-border px-6"
        role="tablist"
      >
        {(["overview", "github", "settings"] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => go(key === "overview" ? {} : { tab: key })}
            className={cn(
              "-mb-px border-b-2 border-transparent pb-2 text-[13px] text-muted-foreground hover:text-foreground",
              tab === key && "border-primary text-foreground",
            )}
          >
            {t(TAB_LABELS[key])}
          </button>
        ))}
      </div>
      <div key={tab} className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        <div className="mx-auto w-full max-w-6xl space-y-8 px-6 py-6">
          {tab !== "github" && <ProjectMode key={project.id} project={project} />}
          {tab === "github" ? (
            <ProjectGithub project={project} />
          ) : tab === "settings" ? (
            <div className="max-w-3xl">
              <ProjectSettings project={project} />
              <ProjectExecution project={project} />
            </div>
          ) : (
            <>
              {factory && <FactoryPanel project={project} />}
              <NowNext work={work} projectId={projectId} titleOf={titleOf} />
              <ProjectSpendCard projectId={projectId} />
              <section
                ref={sessionsRef}
                className="scroll-mt-6"
                aria-label={t("project.page.sessions")}
              >
                <div className="mb-2 flex items-center gap-3">
                  <SectionLabel>{t("project.page.sessions")}</SectionLabel>
                  <div
                    className="flex items-center gap-1"
                    role="tablist"
                    aria-label={t("project.page.show")}
                  >
                    {(["active", "archived"] as const).map((view) => (
                      <button
                        key={view}
                        type="button"
                        role="tab"
                        aria-selected={sessionView === view}
                        onClick={() => {
                          const { archived: _archived, ...rest } = tabSearch;
                          go(view === "archived" ? { ...rest, archived: true } : rest);
                        }}
                        className={cn(
                          "rounded-md px-2 py-0.5 text-2xs text-muted-foreground transition-colors hover:text-foreground",
                          sessionView === view && "bg-accent text-foreground",
                        )}
                      >
                        {view === "active" ? t("project.page.active") : t("project.page.archived")}{" "}
                        · {counts[view]}
                      </button>
                    ))}
                  </div>
                </div>
                {showArchived ? (
                  <ArchivedSessionsList projectId={projectId} />
                ) : active.length > 0 ? (
                  <SessionsList sessions={active} />
                ) : (
                  <div
                    className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground"
                    data-testid="sessions-empty"
                  >
                    <p>{t("project.page.noActiveSessions")}</p>
                    <Button size="sm" asChild>
                      <Link to="/projects/$projectId/new" params={{ projectId }}>
                        <MessageSquarePlus /> {t("project.page.startSession")}
                      </Link>
                    </Button>
                  </div>
                )}
              </section>
              <section id="automations">
                <div className="mb-2 flex items-center gap-2">
                  <SectionLabel>{t("project.page.automations")}</SectionLabel>
                  <Link
                    to="/projects/$projectId/automations"
                    params={{ projectId }}
                    className="ml-auto text-2xs text-muted-foreground hover:text-foreground"
                  >
                    {t("project.page.manageAutomations")}
                  </Link>
                </div>
                <AutomationsPanel projectId={projectId} compact />
              </section>
            </>
          )}
        </div>
      </div>
    </>
  );
}
