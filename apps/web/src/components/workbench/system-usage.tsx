import type { SystemUsage } from "@codeden/contracts";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useClient } from "@/lib/api";
import { useTranslation } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useLayoutStore } from "@/stores/layout";

/** How often the panel asks for a new sample while it shows (not while the tab is hidden). */
const REFRESH_MS = 5_000;

/** "19.4 GB": bytes in binary gigabytes, one decimal under 100. */
export function formatGb(bytes: number): string {
  const gb = bytes / 1024 ** 3;
  return `${gb < 100 ? gb.toFixed(1) : Math.round(gb)} GB`;
}

/** A load as a share of 100: neutral while it's normal, amber when high, red when nearly full. */
function tone(percent: number): string {
  if (percent >= 95) return "bg-status-failed";
  if (percent >= 85) return "bg-status-waiting";
  return "bg-foreground/45";
}

function Meter({
  short,
  label,
  percent,
  value,
  detail,
}: {
  /** "CPU", "RAM", "GPU": the label shown. */
  short: string;
  label: string;
  percent: number | null;
  value: string;
  detail: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`${label}: ${detail}`}
          className="flex min-w-0 flex-1 cursor-default items-center gap-1.5 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <span className="shrink-0 text-3xs font-medium text-muted-foreground" aria-hidden>
            {short}
          </span>
          <span
            className="h-[3px] min-w-6 flex-1 overflow-hidden rounded-full bg-muted"
            aria-hidden
          >
            <span
              className={cn(
                "block h-full rounded-full transition-[width] duration-500",
                tone(percent ?? 0),
              )}
              style={{ width: `${Math.max(4, percent ?? 0)}%` }}
            />
          </span>
          <span className="shrink-0 text-3xs text-muted-foreground tabular-nums">{value}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent side="top">{detail}</TooltipContent>
    </Tooltip>
  );
}

/** The meters for one sample: CPU, memory and, where a tool reports it, the first GPU. */
function Meters({ usage }: { usage: SystemUsage }) {
  const { t } = useTranslation();
  const { cpu, memory } = usage;
  const memPercent = memory.totalBytes > 0 ? (memory.usedBytes / memory.totalBytes) * 100 : 0;
  const gpu = usage.gpus[0];
  return (
    <>
      <Meter
        short="CPU"
        label="CPU"
        percent={cpu.percent}
        value={cpu.percent === null ? "…" : `${Math.round(cpu.percent)}%`}
        detail={t("extra.systemUsage.cpu", {
          value:
            cpu.percent === null ? t("extra.systemUsage.measuring") : `${Math.round(cpu.percent)}%`,
          cores: cpu.cores,
        })}
      />
      <Meter
        short="RAM"
        label={t("workbench.loaded.memory")}
        percent={memPercent}
        value={`${Math.round(memPercent)}%`}
        detail={t("extra.systemUsage.memory", {
          used: formatGb(memory.usedBytes),
          total: formatGb(memory.totalBytes),
        })}
      />
      {gpu && (
        <Meter
          short="GPU"
          label="GPU"
          percent={gpu.percent}
          value={gpu.percent === null ? "–" : `${Math.round(gpu.percent)}%`}
          detail={[
            gpu.name,
            gpu.percent === null
              ? null
              : t("extra.systemUsage.busy", { n: Math.round(gpu.percent) }),
            gpu.memoryUsedBytes !== null && gpu.memoryTotalBytes !== null
              ? t("extra.systemUsage.video", {
                  used: formatGb(gpu.memoryUsedBytes),
                  total: formatGb(gpu.memoryTotalBytes),
                })
              : null,
            usage.gpus.length > 1
              ? t("extra.systemUsage.more", { n: usage.gpus.length - 1 })
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        />
      )}
    </>
  );
}

/**
 * The System strip at the foot of the right panel (§13): live CPU, memory and GPU load of the
 * computer CodeDen runs on, as thin meters with the details in a tooltip. It asks for a sample
 * every few seconds only while it shows and the tab is visible, and can be hidden (Settings ›
 * General brings it back).
 */
export function SystemUsageStrip() {
  const { t } = useTranslation();
  const client = useClient();
  const setVisible = useLayoutStore((s) => s.setSystemUsageVisible);
  const { data, isError } = useQuery({
    queryKey: ["system-usage"],
    queryFn: () => client.getSystemUsage(),
    refetchInterval: REFRESH_MS,
    refetchIntervalInBackground: false,
    staleTime: REFRESH_MS - 500,
    retry: false,
  });
  return (
    <section
      aria-label={t("extra.general.systemUsage")}
      data-testid="system-usage"
      className="group/sys flex h-8 shrink-0 items-center gap-3 border-t border-border px-3"
    >
      {data ? (
        <Meters usage={data} />
      ) : (
        <span className="flex-1 text-3xs text-muted-foreground">
          {isError ? t("extra.systemUsage.unavailable") : t("extra.systemUsage.measuringShort")}
        </span>
      )}
      <button
        type="button"
        onClick={() => setVisible(false)}
        aria-label={t("extra.systemUsage.hide")}
        title={t("extra.systemUsage.hide")}
        className="-mr-1 flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground/70 opacity-0 transition-opacity group-hover/sys:opacity-100 hover:text-foreground focus-visible:opacity-100 touch:opacity-100"
      >
        <X className="size-3" />
      </button>
    </section>
  );
}
