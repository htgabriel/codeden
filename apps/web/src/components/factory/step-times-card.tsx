import type {
  FactoryPipelineStepTimes,
  FactoryStepTime,
  StepTimeRange,
  WorkType,
} from "@codeden/contracts";
import { Timer } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Segmented } from "@/components/automations/form-bits";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useFactoryStepTimes } from "@/lib/factory";
import { i18n, useTranslation } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { TYPE_LABEL } from "./meta";
import {
  barPercent,
  durationsTitle,
  stepDuration,
  TIME_STEP_HELP,
  timeStepLabel,
} from "./step-times";

const PIPELINES: Array<{ id: WorkType; label: string }> = [
  { id: "bug", label: "Bug" },
  { id: "feature", label: "Feature" },
  { id: "docs", label: "Docs" },
];

const RANGES = (): Array<{ id: StepTimeRange; label: string }> => [
  { id: "7d", label: i18n.t("tuning.times.range.7d") },
  { id: "30d", label: i18n.t("tuning.times.range.30d") },
  { id: "all", label: i18n.t("tuning.times.range.all") },
];

type Measure = "elapsed" | "agent";

const MEASURES = (): Array<{ id: Measure; label: string }> => [
  { id: "elapsed", label: i18n.t("tuning.times.elapsed") },
  { id: "agent", label: i18n.t("tuning.times.agent") },
];

const RANGE_TEXT = {
  "7d": "tuning.times.rangeText.7d",
  "30d": "tuning.times.rangeText.30d",
  all: "tuning.times.rangeText.all",
} as const satisfies Record<StepTimeRange, string>;

/**
 * Time per step (§10.1): where the factory's time goes in each pipeline, from waiting for an
 * agent to the merge, as elapsed time and as the time its agents were working. Fetched only while
 * open, like the scorecard beside it.
 */
export function StepTimesCard({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<WorkType>("bug");
  const [range, setRange] = useState<StepTimeRange>("30d");
  const [measure, setMeasure] = useState<Measure>("elapsed");
  const { data, error } = useFactoryStepTimes(projectId, range, open);
  const pipeline = data?.pipelines.find((p) => p.type === type);

  return (
    <details
      className="group rounded-lg border border-border bg-surface text-2xs"
      data-testid="factory-step-times"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="flex cursor-pointer items-center gap-2 px-3 py-1.5 font-medium text-muted-foreground">
        <Timer className="size-3.5" aria-hidden />
        {t("tuning.times.title")}
        <span className="min-w-0 truncate font-normal text-muted-foreground/80">
          {t("tuning.times.subtitle")}
        </span>
      </summary>
      {open && (
        <div className="space-y-2 border-t border-border p-2">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label={t("tuning.times.pipeline")}
              value={type}
              options={PIPELINES}
              onChange={setType}
            />
            <Segmented
              label={t("tuning.times.rangeLabel")}
              value={range}
              options={RANGES()}
              onChange={setRange}
            />
            <Segmented
              label={t("tuning.times.time")}
              value={measure}
              options={MEASURES()}
              onChange={setMeasure}
            />
          </div>
          {error ? (
            <p className="py-4 text-center text-3xs text-status-failed">
              {t("tuning.times.error", { message: error.message })}
            </p>
          ) : !data || data.range !== range || !pipeline ? (
            <Skeleton className="h-24 w-full rounded-md" />
          ) : pipeline.items === 0 ? (
            <p className="py-4 text-center text-3xs text-muted-foreground/70">
              {t("tuning.times.none", {
                type: TYPE_LABEL[type].toLowerCase(),
                range: t(RANGE_TEXT[range]),
              })}
            </p>
          ) : (
            <StepTimesTable pipeline={pipeline} measure={measure} />
          )}
          <p className="px-1 text-3xs text-muted-foreground/80">{t("tuning.times.note")}</p>
        </div>
      )}
    </details>
  );
}

function StepTimesTable({
  pipeline,
  measure,
}: {
  pipeline: FactoryPipelineStepTimes;
  measure: Measure;
}) {
  const { t } = useTranslation();
  const max = Math.max(0, ...pipeline.steps.map((s) => s.elapsed.totalMs));
  const name = measure === "elapsed" ? t("tuning.times.elapsed") : t("tuning.times.agent");
  return (
    <Table className="text-xs" data-testid="factory-step-times-table">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="h-8 text-2xs">{t("tuning.times.step")}</TableHead>
          <TableHead className="h-8 w-[30%] text-2xs">
            <Legend />
          </TableHead>
          <TableHead className="h-8 text-right text-2xs" title={t("tuning.times.itemsTitle")}>
            {t("tuning.times.items")}
          </TableHead>
          <TableHead
            className="h-8 text-right text-2xs"
            title={t("tuning.times.totalTitle", { name })}
          >
            {t("tuning.times.total")}
          </TableHead>
          <TableHead
            className="h-8 text-right text-2xs"
            title={t("tuning.times.averageTitle", { name })}
          >
            {t("tuning.times.average")}
          </TableHead>
          <TableHead
            className="h-8 text-right text-2xs"
            title={t("tuning.times.medianTitle", { name })}
          >
            {t("tuning.times.median")}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {pipeline.steps.map((s) => (
          <StepRow key={s.step} step={s} type={pipeline.type} measure={measure} max={max} />
        ))}
      </TableBody>
    </Table>
  );
}

function StepRow(props: { step: FactoryStepTime; type: WorkType; measure: Measure; max: number }) {
  const { t } = useTranslation();
  const { step: s, type, measure, max } = props;
  const shown = measure === "elapsed" ? s.elapsed : s.agent;
  const none = s.items === 0;
  const title = none
    ? t("tuning.times.noItem")
    : `${durationsTitle(t("tuning.times.elapsed"), s.elapsed)}\n${durationsTitle(t("tuning.times.agent"), s.agent)}`;
  return (
    <TableRow data-testid="factory-step-time-row" data-step={s.step}>
      <TableCell className="py-1.5" title={TIME_STEP_HELP[s.step]}>
        <span className={cn("font-medium", none && "text-muted-foreground")}>
          {timeStepLabel(s.step, type)}
        </span>
      </TableCell>
      <TableCell className="py-1.5" title={title}>
        <Bar
          elapsed={barPercent(s.elapsed.totalMs, max)}
          agent={barPercent(Math.min(s.agent.totalMs, s.elapsed.totalMs), max)}
        />
      </TableCell>
      <Num title={s.current > 0 ? t("tuning.times.nowTitle", { n: s.current }) : undefined}>
        {s.items}
        {s.current > 0 && (
          <span className="text-2xs text-muted-foreground">
            {t("tuning.times.now", { n: s.current })}
          </span>
        )}
      </Num>
      <Num>{none ? "—" : stepDuration(shown.totalMs)}</Num>
      <Num>{stepDuration(shown.averageMs)}</Num>
      <Num>{stepDuration(shown.medianMs)}</Num>
    </TableRow>
  );
}

/** A step's total elapsed time against the longest step's, with the agents' share inside it. */
export function Bar({ elapsed, agent }: { elapsed: number; agent: number }) {
  return (
    <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted/60" aria-hidden>
      <div
        className="absolute inset-y-0 left-0 rounded-full bg-status-running/35"
        style={{ width: `${elapsed}%` }}
      />
      <div
        className="absolute inset-y-0 left-0 rounded-full bg-status-running"
        style={{ width: `${agent}%` }}
      />
    </div>
  );
}

function Legend() {
  const { t } = useTranslation();
  return (
    <span className="flex items-center gap-3 font-normal text-muted-foreground">
      <span className="flex items-center gap-1">
        <span className="size-2 rounded-full bg-status-running/35" /> {t("tuning.times.elapsed")}
      </span>
      <span className="flex items-center gap-1">
        <span className="size-2 rounded-full bg-status-running" /> {t("tuning.times.agentWorking")}
      </span>
    </span>
  );
}

function Num(props: { children: ReactNode; title?: string }) {
  return (
    <TableCell className="py-1.5 text-right whitespace-nowrap tabular-nums" title={props.title}>
      {props.children}
    </TableCell>
  );
}
