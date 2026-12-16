import type { BoxAccountRequest, BoxAccountResult } from "@codeden/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useClient } from "@/lib/api";
import { copyWithFeedback } from "@/lib/copy";
import { useTranslation } from "@/lib/i18n";
import { platform } from "@/lib/platform";

// Never send a device challenge through the event stream, URL, logs or query cache.
export function BoxLoginControls({
  recordId,
  sessionId,
  status,
  refresh,
  stopped = false,
}: {
  recordId: string;
  sessionId: string;
  status?: string;
  refresh?: () => void;
  stopped?: boolean;
}) {
  const { t } = useTranslation();
  const client = useClient();
  const [response, setResponse] = useState<BoxAccountResult>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const act = useCallback(
    async (action: BoxAccountRequest["action"]) => {
      if (lock.current) return;
      lock.current = true;
      setBusy(true);
      try {
        const result = await client.boxAccount({ recordId, sessionId, action });
        setResponse(result);
        setMessage(
          result.state === "connected"
            ? t("extra.boxLogin.signedIn")
            : result.state === "signed-out"
              ? t("extra.boxLogin.signedOut")
              : result.state === "cancelled"
                ? t("extra.boxLogin.cancelled")
                : "",
        );
        if (result.state !== "pending") refresh?.();
      } catch (error) {
        setMessage(error instanceof Error ? error.message : t("extra.boxLogin.retry"));
      } finally {
        lock.current = false;
        setBusy(false);
      }
    },
    [client, recordId, sessionId, refresh, t],
  );
  const prompt = response?.state === "pending" ? response : undefined;
  useEffect(() => {
    if (!prompt) return;
    const id = setInterval(() => {
      if (Date.now() >= Date.parse(prompt.expiresAt)) {
        setResponse(undefined);
        setMessage(t("extra.boxLogin.expired"));
        return;
      }
      void act("check");
    }, 4000);
    return () => clearInterval(id);
  }, [prompt, act, t]);
  const connected = (response?.state ?? status) === "connected";
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {prompt ? (
        <>
          <p className="w-full">{t("extra.boxLogin.approve")}</p>
          <code className="rounded bg-background px-2 py-1 font-mono text-sm tracking-widest">
            {prompt.userCode}
          </code>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void copyWithFeedback(prompt.userCode)}
          >
            {t("extra.boxLogin.copy")}
          </Button>
          <Button size="sm" onClick={() => platform.openExternal(prompt.verificationUrl)}>
            {t("extra.boxLogin.openai")}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act("cancel")}>
            {t("common.cancel")}
          </Button>
        </>
      ) : (
        <>
          {!connected && (
            <Button size="sm" disabled={busy} onClick={() => void act("login")}>
              {status === "pending" ? t("extra.boxLogin.continue") : t("extra.boxLogin.signIn")}
            </Button>
          )}
          <Button size="sm" disabled={busy} variant="outline" onClick={() => void act("check")}>
            {t("extra.boxLogin.check")}
          </Button>
          {connected && stopped && (
            <Button size="sm" disabled={busy} variant="ghost" onClick={() => void act("logout")}>
              {t("extra.boxLogin.signOut")}
            </Button>
          )}
        </>
      )}
      {message && <span role="status">{message}</span>}
    </div>
  );
}
