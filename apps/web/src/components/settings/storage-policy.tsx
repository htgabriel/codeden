import type { Settings } from "@codeden/contracts";
import { useQuery } from "@tanstack/react-query";
import { NumberField } from "@/components/common/number-field";
import { Switch } from "@/components/ui/switch";
import { useClient } from "@/lib/api";
import { useTranslation } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { SettingRow, SettingsSection, useSettings } from "./settings-ui";

const control = "rounded-lg border bg-background text-xs px-2 h-8";
const fields = [
  ["afterDays", "storage.policy.fields.afterDays", 1, 365],
  ["mergedMinutes", "storage.policy.fields.mergedMinutes", 0, 1440],
  ["budgetGiB", "storage.policy.fields.budgetGiB", 1, 100000],
  ["reserveGiB", "storage.policy.fields.reserveGiB", 0, 100000],
  ["idleMinutes", "storage.policy.fields.idleMinutes", 1, 1440],
  ["maxRunners", "storage.policy.fields.maxRunners", 1, 100],
  ["poolSize", "storage.policy.fields.poolSize", 1, 20],
  ["maxRetained", "storage.policy.fields.maxRetained", 1, 1000],
  ["hourlyUsd", "storage.policy.fields.hourlyUsd", 0, 10000],
  ["monthlyUsd", "storage.policy.fields.monthlyUsd", 0, 1000000],
] as const;
export function Policy() {
  const { t } = useTranslation();
  const {
    settings: { worktrees: p },
    update,
  } = useSettings();
  const client = useClient();
  const status = useQuery({
    queryKey: ["execution", "backends"],
    queryFn: () => client.executionBackends(),
    retry: false,
  });
  const patch = (worktrees: Partial<Settings["worktrees"]>) => update({ worktrees });
  return (
    <SettingsSection
      title={t("storage.policy.title")}
      description={t("storage.policy.description")}
    >
      <SettingRow label={t("storage.policy.cleanup")} help={t("storage.policy.cleanupHelp")}>
        <Switch checked={p.cleanup} onCheckedChange={(cleanup) => patch({ cleanup })} />
      </SettingRow>
      {fields.map(([key, labelKey, min, max]) => {
        const label = t(labelKey);
        return (
          <SettingRow key={key} label={label}>
            {key === "hourlyUsd" || key === "monthlyUsd" ? (
              <input
                type="number"
                key={p[key]}
                min={0}
                step="0.01"
                aria-label={label}
                defaultValue={p[key]}
                className={cn(control, "w-24")}
                onBlur={(e) => {
                  if (e.currentTarget.validity.valid && e.currentTarget.value)
                    patch({ [key]: Number(e.currentTarget.value) });
                }}
              />
            ) : (
              <NumberField
                aria-label={label}
                min={min}
                max={max}
                value={p[key]}
                onChange={(n) => patch({ [key]: n })}
                wrapperClassName="w-24"
                className="h-8 text-xs"
              />
            )}
          </SettingRow>
        );
      })}
      <SettingRow
        label={t("storage.policy.retire")}
        help={t("storage.policy.retireHelp", { days: p.branchDays })}
      >
        <Switch
          checked={p.retireBranches}
          onCheckedChange={(retireBranches) => patch({ retireBranches })}
        />
      </SettingRow>
      <SettingRow
        label={t("storage.policy.deviceLogin")}
        help={t("storage.policy.deviceLoginHelp")}
      >
        <Switch
          checked={p.boxDeviceLogin}
          onCheckedChange={(boxDeviceLogin) => patch({ boxDeviceLogin })}
        />
      </SettingRow>
      <SettingRow label={t("storage.policy.backups")} help={t("storage.policy.backupsHelp")}>
        <Switch
          checked={p.factoryBoxBackups}
          onCheckedChange={(factoryBoxBackups) => patch({ factoryBoxBackups })}
        />
      </SettingRow>
      <SettingRow label={t("storage.policy.remoteOnly")} help={t("storage.policy.remoteOnlyHelp")}>
        <select
          className={control}
          aria-label={t("storage.policy.backend")}
          value={p.remoteOnly}
          onChange={(e) => patch({ remoteOnly: e.target.value as typeof p.remoteOnly })}
        >
          <option value="off">{t("storage.policy.defaults")}</option>
          {status.data?.backends
            .filter((b) => b.backend !== "local")
            .map((b) => (
              <option key={b.backend} value={b.backend} disabled={!b.available}>
                {b.backend === "docker" ? "Docker" : "Upstash Box"}
              </option>
            ))}
        </select>
      </SettingRow>
      {status.data?.backends
        .filter((b) => !b.available)
        .map((b) => (
          <p key={b.backend} className="px-4 py-3 text-xs text-muted-foreground">
            {b.backend} · {b.reason} {b.fix}
          </p>
        ))}
    </SettingsSection>
  );
}
