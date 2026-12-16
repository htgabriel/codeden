import type { BrowserAgentAction } from "@codeden/contracts";
import { textMap } from "@/components/factory/meta";
import { i18n } from "@/lib/i18n";

export const ACTION_LABEL: Record<BrowserAgentAction, string> = textMap(
  [
    "navigate",
    "snapshot",
    "screenshot",
    "click",
    "hover",
    "drag",
    "scroll",
    "type",
    "press",
    "select",
    "upload",
    "dialog",
    "wait",
    "evaluate",
    "logs",
  ],
  (k) => i18n.t(`extra.browserAction.${k}`),
);
