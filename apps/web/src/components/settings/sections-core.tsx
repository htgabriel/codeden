import type { Role, UiLanguagePreference } from "@codeden/contracts";
import { PickerFooterChoice } from "@/components/composer/model-picker/footer";
import { ModelPicker } from "@/components/composer/model-picker/model-picker";
import { KillSwitchButton } from "@/components/factory/kill-switch";
import { AUTONOMY } from "@/components/thread/autonomy";
import { Switch } from "@/components/ui/switch";
import { useTranslation } from "@/lib/i18n";
import { useSnapshotData } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { useLanguageStore } from "@/stores/language";
import { useLayoutStore } from "@/stores/layout";
import { type ThemePreference, useThemeStore } from "@/stores/theme";
import { AgentEnvironmentSettings } from "./agent-environment";
import { CliUpdates } from "./cli-updates";
import { CustomModelSettings } from "./custom-models";
import { ModelVisibilitySettings } from "./model-visibility";
import { ProviderHistorySettings } from "./provider-history";
import { Segmented, SettingRow, SettingsSection, useSettings } from "./settings-ui";
import { TokenSaverSettingsSection } from "./token-saver";
import { UpdateModeSetting } from "./update-mode";

export function GeneralSettings() {
  const { t } = useTranslation();
  const { settings, update } = useSettings();
  const preference = useThemeStore((s) => s.preference);
  const setPreference = useThemeStore((s) => s.setPreference);
  const language = useLanguageStore((s) => s.preference);
  const setLanguage = useLanguageStore((s) => s.setPreference);
  const density = useLayoutStore((s) => s.density);
  const setDensity = useLayoutStore((s) => s.setDensity);
  const systemUsage = useLayoutStore((s) => s.systemUsageVisible);
  const setSystemUsage = useLayoutStore((s) => s.setSystemUsageVisible);
  return (
    <>
      <SettingsSection title={t("settings.appearance.title")}>
        <SettingRow
          label={t("settings.appearance.theme")}
          help={t("settings.appearance.themeHelp")}
        >
          <Segmented<ThemePreference>
            value={preference}
            onChange={(v) => {
              setPreference(v);
              update({ appearance: { theme: v } });
            }}
            options={[
              { value: "dark", label: t("settings.appearance.dark") },
              { value: "light", label: t("settings.appearance.light") },
              { value: "system", label: t("settings.appearance.system") },
            ]}
          />
        </SettingRow>
        <SettingRow
          label={t("settings.appearance.language")}
          help={t("settings.appearance.languageHelp")}
        >
          <Segmented<UiLanguagePreference>
            value={language}
            onChange={(v) => {
              setLanguage(v);
              update({ appearance: { language: v } });
            }}
            options={[
              { value: "auto", label: t("settings.appearance.auto") },
              // Each language is named in itself, so it can be found from any language.
              { value: "en", label: "English" },
              { value: "pt-BR", label: "Português (Brasil)" },
            ]}
          />
        </SettingRow>
        <SettingRow label="Display density" help="Spacing and text size on this device.">
          <Segmented<typeof density>
            value={density}
            onChange={setDensity}
            options={[
              { value: "comfortable", label: "Comfortable" },
              { value: "compact", label: "Compact" },
            ]}
          />
        </SettingRow>
        <SettingRow
          label="System usage"
          help="CPU, memory and GPU load at the foot of a session's side panel."
        >
          <Switch
            checked={systemUsage}
            aria-label="Show system usage"
            onCheckedChange={setSystemUsage}
          />
        </SettingRow>
      </SettingsSection>
      <SettingsSection
        title={t("prefs.general.followupsTitle")}
        description={t("prefs.general.followupsDescription")}
      >
        <SettingRow label={t("prefs.general.showFollowups")}>
          <Switch
            checked={settings.followups.enabled}
            onCheckedChange={(v) => update({ followups: { enabled: v } })}
          />
        </SettingRow>
        <SettingRow
          label={t("prefs.general.sendOnClick")}
          help={t("prefs.general.sendOnClickHelp")}
        >
          <Switch
            checked={settings.followups.sendOnClick}
            onCheckedChange={(v) => update({ followups: { sendOnClick: v } })}
          />
        </SettingRow>
      </SettingsSection>
      <SettingsSection
        title={t("prefs.general.agentSessionsTitle")}
        description="Keep agent sessions going on their own."
      >
        <SettingRow
          label={t("prefs.general.prFeedback")}
          help="Tell the agent when its pull request fails checks, gets review comments or conflicts."
          hint={t("prefs.general.prFeedbackHelp")}
        >
          <Switch
            checked={settings.sessions.prFeedback}
            onCheckedChange={(v) => update({ sessions: { prFeedback: v } })}
          />
        </SettingRow>
        <SettingRow
          label={t("prefs.general.autoRetry")}
          help="Carry on after an overloaded API, a dropped connection or a usage limit."
          hint={t("prefs.general.autoRetryHelp")}
        >
          <Switch
            checked={settings.sessions.autoRetry}
            onCheckedChange={(v) => update({ sessions: { autoRetry: v } })}
          />
        </SettingRow>
      </SettingsSection>
      <TokenSaverSettingsSection />
      <AgentEnvironmentSettings />
      <SettingsSection title={t("prefs.general.backgroundTitle")}>
        <SettingRow
          label={t("prefs.general.automations")}
          help={t("prefs.general.automationsHelp")}
        >
          <Switch
            checked={settings.automations.enabled}
            onCheckedChange={(v) => update({ automations: { enabled: v } })}
          />
        </SettingRow>
        <SettingRow
          label={t("prefs.general.killSwitch")}
          help={
            settings.factory.killSwitch
              ? t("prefs.general.killSwitchOn")
              : t("prefs.general.killSwitchOff")
          }
        >
          <KillSwitchButton scope="global" on={settings.factory.killSwitch} size="xs" />
        </SettingRow>
        <UpdateModeSetting />
      </SettingsSection>
    </>
  );
}

const roles: Role[] = ["orchestrator", "pm", "agent"];

export function ProviderSettings() {
  const { t } = useTranslation();
  const { settings, update } = useSettings();
  const providers = useSnapshotData((s) => s.runner.providers, []);
  return (
    <>
      <div id="cli-updates" className="scroll-mt-4">
        <CliUpdates />
      </div>
      <SettingsSection
        title={t("prefs.providers.rolesTitle")}
        description={t("prefs.providers.rolesDescription")}
      >
        {roles.map((role) => {
          const current = settings.providers[role];
          const auto = current.provider === "auto";
          return (
            <SettingRow
              key={role}
              label={t(`prefs.providers.roles.${role}.label`)}
              help={t(`prefs.providers.roles.${role}.help`)}
            >
              <div className="rounded-lg border border-border px-1 py-0.5">
                <ModelPicker
                  providers={providers}
                  align="end"
                  placeholder={t("settings.appearance.auto")}
                  value={
                    auto
                      ? null
                      : {
                          provider: current.provider,
                          model: current.model,
                          effort: current.effort,
                          speed: current.speed ?? null,
                        }
                  }
                  onChange={(next) => update({ providers: { [role]: next } })}
                  footer={(close) => (
                    <PickerFooterChoice
                      active={auto}
                      onClick={() => {
                        update({
                          providers: {
                            [role]: { provider: "auto", model: null, effort: null, speed: null },
                          },
                        });
                        close();
                      }}
                    >
                      {t("prefs.providers.autoChoice")}
                    </PickerFooterChoice>
                  )}
                />
              </div>
            </SettingRow>
          );
        })}
        <SettingRow
          label={t("prefs.providers.autoSwitch")}
          help={t("prefs.providers.autoSwitchHelp")}
        >
          <Switch
            checked={settings.providers.autoSwitchOnLimit}
            onCheckedChange={(v) => update({ providers: { autoSwitchOnLimit: v } })}
          />
        </SettingRow>
      </SettingsSection>
      <ModelVisibilitySettings />
      <CustomModelSettings />
      <ProviderHistorySettings />
    </>
  );
}

export function AutonomySettings() {
  const { t } = useTranslation();
  const { settings, update } = useSettings();
  return (
    <SettingsSection
      title={t("prefs.autonomy.title")}
      description={t("prefs.autonomy.description")}
    >
      <div className="grid gap-2 p-3">
        {(Object.keys(AUTONOMY) as (keyof typeof AUTONOMY)[]).map((level) => {
          const a = AUTONOMY[level];
          const active = settings.autonomy.default === level;
          return (
            <button
              key={level}
              type="button"
              onClick={() => update({ autonomy: { default: level } })}
              className={cn(
                "flex items-start gap-3 rounded-lg border p-3 text-left transition-colors",
                active ? "border-primary/50 bg-primary/[0.06]" : "border-border hover:bg-accent/40",
              )}
            >
              <a.icon className={cn("mt-0.5 size-4", a.tone)} />
              <span>
                <span className="block text-[13.5px] font-medium">
                  {a.label}
                  {level === "auto" && (
                    <span className="ml-2 text-2xs font-normal text-muted-foreground">
                      {t("prefs.autonomy.recommended")}
                    </span>
                  )}
                </span>
                <span className="block text-2xs text-muted-foreground">{a.description}</span>
              </span>
            </button>
          );
        })}
      </div>
      <SettingRow label={t("prefs.autonomy.risky")} help={t("prefs.autonomy.riskyHelp")}>
        <span className="text-2xs text-muted-foreground">{t("prefs.autonomy.alwaysAsk")}</span>
      </SettingRow>
    </SettingsSection>
  );
}

export function UtilitySettings() {
  const { t } = useTranslation();
  const { settings, update } = useSettings();
  const providers = useSnapshotData((s) => s.runner.providers, []);
  const jobs = ["followups", "sessionTitles", "noticeSummaries", "handoffSummaries"] as const;
  const utilityAuto = settings.utilityModel.provider === "auto";
  return (
    <SettingsSection
      title={t("settings.sections.utility")}
      description={t("prefs.utility.description")}
    >
      <SettingRow label={t("prefs.utility.model")}>
        <div className="rounded-lg border border-border px-1 py-0.5">
          <ModelPicker
            providers={providers}
            align="end"
            effort={false}
            placeholder={t("prefs.utility.placeholder")}
            value={
              utilityAuto
                ? null
                : {
                    provider: settings.utilityModel.provider,
                    model: settings.utilityModel.model,
                    speed: settings.utilityModel.speed ?? null,
                    effort: null,
                  }
            }
            onChange={(next) =>
              update({
                utilityModel: {
                  provider: next.provider,
                  model: next.model,
                  speed: next.speed ?? null,
                },
              })
            }
            footer={(close) => (
              <PickerFooterChoice
                active={utilityAuto}
                onClick={() => {
                  update({ utilityModel: { provider: "auto", model: null, speed: null } });
                  close();
                }}
              >
                {t("prefs.utility.autoChoice")}
              </PickerFooterChoice>
            )}
          />
        </div>
      </SettingRow>
      {jobs.map((key) => (
        <SettingRow
          key={key}
          label={t(`prefs.utility.jobs.${key}.label`)}
          help={t(`prefs.utility.jobs.${key}.help`)}
        >
          <Switch
            checked={settings.utilityModel.jobs[key]}
            onCheckedChange={(v) => update({ utilityModel: { jobs: { [key]: v } } })}
          />
        </SettingRow>
      ))}
    </SettingsSection>
  );
}
