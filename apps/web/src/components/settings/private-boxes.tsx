import type { BoxAccount } from "@codeden/contracts";
import { useState } from "react";
import { toast } from "sonner";
import { BoxLoginControls } from "@/components/box-login-controls";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useClient } from "@/lib/api";
import { useTranslation } from "@/lib/i18n";
import { useSnapshotData } from "@/lib/queries";
import { SettingsSection, useSettings } from "./settings-ui";

export function PrivateBoxes({
  accounts,
  refresh,
}: {
  accounts: BoxAccount[];
  refresh: () => void;
}) {
  const { t } = useTranslation();
  const {
    settings: { worktrees: p },
    update,
  } = useSettings();
  const projects = useSnapshotData((s) => s.projects, []).filter((a) => a.kind === "github");
  const sessions = useSnapshotData((s) => s.sessions, []);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const client = useClient();
  const discard = async (recordId: string) => {
    setBusy(true);
    try {
      await client.boxAccount({ action: "disconnect", recordId, sessionId: null });
      setConfirm("");
      refresh();
      toast.success(t("storage.boxes.removed"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("storage.boxes.removeFailed"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <SettingsSection title={t("storage.boxes.title")} description={t("storage.boxes.description")}>
      <div className="space-y-3 p-4 text-xs">
        <p className="text-muted-foreground">{t("storage.boxes.intro")}</p>
        {!projects.length && <p>{t("storage.boxes.addProject")}</p>}
        {projects.map((project) => (
          <div className="flex flex-wrap items-center gap-3" key={project.id}>
            <strong className="mr-auto">{project.name}</strong>
            {(["personalBoxProjects", "factoryBoxProjects"] as const).map((key) => {
              const label =
                key === "personalBoxProjects"
                  ? t("storage.boxes.personal")
                  : t("storage.boxes.trusted");
              return (
                <div className="flex items-center gap-2" key={key}>
                  {label}
                  <Switch
                    aria-label={`${project.name} · ${label}`}
                    checked={p[key].includes(project.id)}
                    onCheckedChange={(enabled) =>
                      update({
                        worktrees: {
                          [key]: enabled
                            ? [...p[key], project.id]
                            : p[key].filter((id) => id !== project.id),
                        },
                      })
                    }
                  />
                </div>
              );
            })}
          </div>
        ))}
        {accounts.map((a) => {
          const s = sessions.find((row) => row.id === a.sessionId);
          return (
            <div key={a.recordId} className="space-y-2 border-t pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <strong>
                  {projects.find((pr) => pr.id === a.projectId)?.name ?? "Box"} · {a.provider}
                </strong>
                <span className="rounded border px-2 py-0.5 capitalize">{a.state}</span>
                <span>
                  {a.purpose} · {a.identity}
                </span>
                {a.identity === "subscription" && (
                  <span>
                    {a.status}
                    {a.checkedAt &&
                      t("storage.boxes.checked", { at: new Date(a.checkedAt).toLocaleString() })}
                  </span>
                )}
              </div>
              <p className="break-all text-muted-foreground">
                codeden-{a.recordId}
                {s && ` · ${s.title}`}
              </p>
              {a.state === "held" && <p>{t("storage.boxes.held")}</p>}
              {a.state === "outdated" && <p>{t("storage.boxes.outdated")}</p>}
              {a.state === "leased" && a.identity === "subscription" && a.sessionId && (
                <BoxLoginControls
                  key={a.sessionId}
                  recordId={a.recordId}
                  sessionId={a.sessionId}
                  status={a.status}
                  refresh={refresh}
                  stopped={!!s && ["failed", "completed", "stopped"].includes(s.status)}
                />
              )}
              {!a.sessionId &&
                a.purpose !== "dedicated" &&
                (confirm === a.recordId ? (
                  <div className="space-y-2">
                    <p>{t("storage.boxes.confirm")}</p>
                    <Button
                      size="sm"
                      disabled={busy}
                      variant="destructive"
                      onClick={() => void discard(a.recordId)}
                    >
                      {t("storage.boxes.delete")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => setConfirm("")}
                    >
                      {t("common.cancel")}
                    </Button>
                  </div>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => setConfirm(a.recordId)}>
                    {t("storage.boxes.deleteBox")}
                  </Button>
                ))}
            </div>
          );
        })}
      </div>
    </SettingsSection>
  );
}
