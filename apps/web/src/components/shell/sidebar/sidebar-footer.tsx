import { Link } from "@tanstack/react-router";
import { Blocks, Keyboard, Moon, Settings, SlidersHorizontal, Sun } from "lucide-react";
import { StatusDot } from "@/components/common/status-dot";
import { providerAvailability } from "@/components/composer/model-picker/logic";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { isMockMode } from "@/lib/api";
import { useCliUpdates } from "@/lib/cli-updates";
import { useTranslation } from "@/lib/i18n";
import { useSetupStatus, useSnapshotData } from "@/lib/queries";
import { runnerStatusText } from "@/lib/runner-status";
import { cn } from "@/lib/utils";
import { useConnectionStore } from "@/stores/connection";
import { resolveTheme, useThemeStore } from "@/stores/theme";
import { useUiStore } from "@/stores/ui";

function IconButton({
  label,
  children,
  onClick,
}: {
  label: string;
  children: React.ReactNode;
  onClick?: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          onClick={onClick}
          aria-label={label}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** Use the same enabled providers and sign-in checks as the picker. */
function ProviderStatus({ count }: { count: number }) {
  const { t } = useTranslation();
  const { data } = useSetupStatus({ staleTime: 60_000 });
  const disabled = useSnapshotData((s) => s.settings.providers.disabled, []);
  const runner = useConnectionStore((s) => s.runner);
  const connected = useConnectionStore((s) => s.socket === "open") && runner?.state === "connected";
  const enabled = (runner?.providers ?? []).filter((p) => !disabled.includes(p.id));
  const ready = enabled.filter((p) => providerAvailability(p.id, data?.checks).ready);
  const summary = !connected
    ? t("extra.providers.offline")
    : data
      ? t("extra.providers.ready", { ready: ready.length, total: enabled.length })
      : t("extra.providers.enabled", { n: enabled.length });
  return (
    <Link
      to="/settings/$section"
      params={{ section: "providers" }}
      className="mx-3 flex min-h-9 shrink-0 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium hover:bg-sidebar-accent pointer-coarse:min-h-11"
    >
      <Blocks className="size-4 text-muted-foreground" /> {t("settings.sections.providers")}
      <span className="ml-auto text-xs text-muted-foreground">{summary}</span>
      {count > 0 && (
        <span className="ml-auto text-xs text-status-waiting">
          {t("extra.providers.updates", { count })}
        </span>
      )}
    </Link>
  );
}

/** Quick actions and connection problems. `compact` renders a vertical stack for the rail. */
export function SidebarFooter({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const { count } = useCliUpdates();
  const runner = useConnectionStore((s) => s.runner);
  const socket = useConnectionStore((s) => s.socket);
  const preference = useThemeStore((s) => s.preference);
  const toggleTheme = useThemeStore((s) => s.toggle);
  const openShortcuts = useUiStore((s) => s.setShortcutsOpen);
  const dark = resolveTheme(preference) === "dark";

  const status = runnerStatusText(socket, runner);

  return (
    <>
      {!compact && <ProviderStatus count={count} />}
      <div
        className={cn(
          "flex border-t border-sidebar-border p-2",
          compact ? "flex-col items-center gap-1" : "items-center justify-between gap-0.5",
        )}
      >
        {status && (
          <div
            className={cn(
              "flex min-w-0 items-center gap-2 text-2xs text-muted-foreground",
              compact ? "mb-1" : "flex-1 px-1.5",
            )}
            title={status.detail}
          >
            <StatusDot tone={status.tone} />
            <span className={compact ? "sr-only" : "truncate"}>{status.label}</span>
          </div>
        )}
        {!compact && isMockMode && (
          <span className="rounded border border-border px-1 text-3xs tracking-wide text-muted-foreground/80 uppercase">
            mock
          </span>
        )}
        <IconButton label={t("sidebar.keyboardShortcuts")} onClick={() => openShortcuts(true)}>
          <Keyboard />
        </IconButton>
        <IconButton
          label={dark ? t("sidebar.lightTheme") : t("sidebar.darkTheme")}
          onClick={toggleTheme}
        >
          {dark ? <Sun /> : <Moon />}
        </IconButton>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground"
              aria-label={t("sidebar.agentConfiguration")}
              asChild
            >
              <Link to="/agents">
                <SlidersHorizontal />
              </Link>
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t("sidebar.agentConfiguration")}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground"
              aria-label={count ? t("extra.sidebar.cliUpdates", { count }) : t("common.settings")}
              asChild
            >
              <Link to="/settings/$section" params={{ section: "general" }} className="relative">
                <Settings />
                {count > 0 && (
                  <span
                    aria-hidden
                    className="absolute top-1 right-1 size-2 rounded-full bg-primary ring-2 ring-sidebar"
                  />
                )}
              </Link>
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            {count ? t("extra.sidebar.cliUpdatesTip") : t("common.settings")}
          </TooltipContent>
        </Tooltip>
      </div>
    </>
  );
}
