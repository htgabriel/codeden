import type { RunnerConnectionStatus } from "@codeden/contracts";
import { i18n } from "@/lib/i18n";

export type RunnerStatusTone = "waiting" | "failed";

/**
 * The sidebar's one-line connection status and its tooltip. While the server waits for a
 * runner it is starting, the line says so; a runner that crashed during start-up shows why in
 * the tooltip (the server puts the end of `logs/runner.log` in `lastError`).
 */
export function runnerStatusText(
  socket: string,
  runner: RunnerConnectionStatus | null,
): { tone: RunnerStatusTone; label: string; detail: string } | null {
  const t = i18n.t;
  if (socket !== "open")
    return {
      tone: "failed",
      label: t("messages.runner.connecting"),
      detail: t("messages.runner.connecting"),
    };
  if (!runner)
    return {
      tone: "waiting",
      label: t("messages.runner.unknown"),
      detail: t("messages.runner.unknown"),
    };
  const note = runner.lastError ? `\n${runner.lastError}` : "";
  switch (runner.state) {
    case "connected":
      return null;
    case "starting":
      return {
        tone: "waiting",
        label: t("messages.runner.starting"),
        detail: `${t("messages.runner.starting")}${note}`,
      };
    default:
      return {
        tone: runner.lastError ? "failed" : "waiting",
        label: t("messages.runner.state", { state: runner.state }),
        detail: `${t("messages.runner.state", { state: runner.state })}${note}`,
      };
  }
}
