import type { FactoryStatus } from "@codeden/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { MonitorPlay, Radar, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { IconAction } from "@/components/common/icon-action";
import { Button } from "@/components/ui/button";
import { useClient } from "@/lib/api";
import { factoryKeys } from "@/lib/factory";
import { useTranslation } from "@/lib/i18n";
import { checkNowHelp, LOOP_LABEL } from "./meta";

/**
 * "Check now" and, in a dark factory, "Run scout now" on the factory panel (§10.1). Both return
 * the fresh status, which replaces the cached one.
 */
export function FactoryRunButtons({ f, stopped }: { f: FactoryStatus; stopped: boolean }) {
  const { t } = useTranslation();
  const client = useClient();
  const queryClient = useQueryClient();
  const show = (s: FactoryStatus) => queryClient.setQueryData(factoryKeys.status(f.projectId), s);
  const check = useMutation({
    mutationFn: () => client.factory.tick(f.projectId),
    onSuccess: (s) => {
      show(s);
      toast.success(
        t("project.factoryActions.checked", {
          state: LOOP_LABEL[s.loopState].label.toLowerCase(),
        }),
      );
    },
    onError: (e) =>
      toast.error(t("project.factoryActions.checkFailed"), { description: e.message }),
  });
  const scout = useMutation({
    mutationFn: () => client.factory.runScout(f.projectId),
    onSuccess: (s) => {
      show(s);
      toast.success(t("project.factoryActions.scoutStarted"), {
        description: t("project.factoryActions.scoutStartedHint"),
      });
    },
    onError: (e) => {
      toast.error(t("project.factoryActions.scoutFailed"), { description: e.message });
      void queryClient.invalidateQueries({ queryKey: factoryKeys.status(f.projectId) });
    },
  });
  const blocked = f.scout?.runNowBlockedBy ?? null;
  return (
    <>
      <IconAction
        label={t("project.factoryActions.checkNow")}
        hint={
          stopped ? (
            t("project.factoryActions.killSwitchOn")
          ) : (
            <>
              <span className="font-medium">{t("project.factoryActions.checkNow")}.</span>{" "}
              {checkNowHelp(f.mode === "dark_factory")}
            </>
          )
        }
        disabled={check.isPending || stopped}
        onClick={() => check.mutate()}
        testId="factory-check-now"
      >
        <RefreshCw />
      </IconAction>
      {f.mode === "dark_factory" && f.scout && (
        <IconAction
          label={t("project.factoryActions.runScout")}
          hint={
            <>
              <span className="font-medium">{t("project.factoryActions.runScout")}.</span>{" "}
              {blocked ?? t("extra.factoryActions.scoutHelp")}
            </>
          }
          disabled={scout.isPending || blocked !== null}
          onClick={() => scout.mutate()}
          testId="factory-run-scout"
        >
          <Radar />
        </IconAction>
      )}
    </>
  );
}

/**
 * Opens the Factory view (`/projects/$projectId/factory/view`): the full-screen live view of the
 * factory. Only offered for projects in a factory mode.
 */
export function OpenFactoryViewButton({
  projectId,
  variant = "ghost",
}: {
  projectId: string;
  variant?: "ghost" | "outline";
}) {
  const { t } = useTranslation();
  return (
    <Button size="sm" variant={variant} asChild>
      <Link
        to="/projects/$projectId/factory/view"
        params={{ projectId }}
        data-testid="open-factory-view"
      >
        <MonitorPlay /> {t("project.factoryActions.factoryView")}
      </Link>
    </Button>
  );
}
