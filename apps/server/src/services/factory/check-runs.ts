type CheckRun = {
  id: number;
  name: string;
  app: { id: number } | null;
  conclusion: string | null;
};

/** The caller supplies check runs for one SHA. Keep an unsuperseded cancellation red. */
export function withoutSupersededCancellations<T extends CheckRun>(runs: T[]): T[] {
  const latest = new Map<string, number>();
  const key = (run: T) => JSON.stringify([run.app?.id, run.name]);
  for (const run of runs) {
    if (!run.app || run.conclusion === "cancelled") continue;
    const context = key(run);
    latest.set(context, Math.max(latest.get(context) ?? 0, run.id));
  }
  return runs.filter(
    (run) => run.conclusion !== "cancelled" || !run.app || (latest.get(key(run)) ?? 0) <= run.id,
  );
}
