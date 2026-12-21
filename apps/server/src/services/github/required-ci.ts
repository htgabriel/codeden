import type { GithubClient } from "./client";

type Repo = { owner: string; repo: string };
type RequiredCheck = { name: string; appId: number | null };
export type CheckObservation = {
  name: string;
  appId: number | null;
  kind: "check" | "status";
  id: number;
  head: string;
  result: string;
};

/** Latest observation by provider/type for the precise head. The two APIs can both host a context. */
export function requiredCiBlocker(
  required: RequiredCheck[],
  head: string,
  observations: CheckObservation[],
): string | null {
  const unmet: string[] = [];
  for (const { name, appId } of required) {
    const latest = new Map<string, CheckObservation>();
    for (const check of observations) {
      if (check.head !== head || check.name !== name || (appId !== null && appId !== check.appId))
        continue;
      const key = `${check.kind}:${check.appId ?? "none"}`;
      if ((latest.get(key)?.id ?? 0) < check.id) latest.set(key, check);
    }
    if (latest.size === 0) unmet.push(`${name} (not reported)`);
    else {
      for (const result of new Set([...latest.values()].map((check) => check.result))) {
        if (result !== "success") unmet.push(`${name} (${result})`);
      }
    }
  }
  return unmet.length
    ? `Required GitHub CI has not succeeded on ${head.slice(0, 7)}: ${[...new Set(unmet)].join(", ")}`
    : null;
}

interface ProtectedPull {
  headRefOid: string;
  baseRefName: string;
  state: string;
  isDraft: boolean;
  baseRef: {
    branchProtectionRule: {
      requiresStatusChecks: boolean;
      requiredStatusCheckContexts: string[] | null;
      requiredStatusChecks: Array<{
        context: string;
        app: { databaseId: number | null } | null;
      }> | null;
    } | null;
    refUpdateRule: { requiredStatusCheckContexts: Array<string | null> | null } | null;
  } | null;
}

export function branchRequiredChecks(
  rules: Array<{ type: string; parameters?: unknown }>,
  classic: NonNullable<ProtectedPull["baseRef"]>["branchProtectionRule"],
): RequiredCheck[] {
  const required: RequiredCheck[] = [];
  for (const rule of rules) {
    if (rule.type === "workflows" || rule.type === "required_workflows")
      throw new Error("Required workflows are not represented by status check contexts");
    if (rule.type !== "required_status_checks") continue;
    const list = (rule.parameters as { required_status_checks?: unknown } | undefined)
      ?.required_status_checks;
    if (!Array.isArray(list)) throw new Error("Incomplete GitHub required status check rule");
    for (const entry of list) {
      const context: unknown = entry?.context;
      const integration: unknown = entry?.integration_id;
      if (
        typeof context !== "string" ||
        !context ||
        (integration != null && (typeof integration !== "number" || !Number.isInteger(integration)))
      )
        throw new Error("Incomplete GitHub required status check context");
      required.push({
        name: context,
        appId: typeof integration === "number" && integration > 0 ? integration : null,
      });
    }
  }
  if (classic && typeof classic.requiresStatusChecks !== "boolean")
    throw new Error("GitHub classic protection did not report its required checks");
  if (classic?.requiresStatusChecks) {
    const names = classic.requiredStatusCheckContexts;
    if (!Array.isArray(names) || !names.length || names.some((n) => typeof n !== "string" || !n))
      throw new Error("GitHub classic protection did not name its required checks");
    const descriptions = classic.requiredStatusChecks;
    if (
      !Array.isArray(descriptions) ||
      names.some((name) => !descriptions.some((description) => description?.context === name))
    )
      throw new Error("Could not verify the source of classic GitHub required checks");
    for (const description of descriptions) {
      if (!description || !names.includes(description.context))
        throw new Error("Incomplete classic GitHub required status check");
      const app = description.app;
      if (app !== null && (!app?.databaseId || !Number.isInteger(app.databaseId)))
        throw new Error("Could not verify the source of a classic GitHub required check");
      required.push({ name: description.context, appId: app?.databaseId ?? null });
    }
  }
  return required;
}

/** Additional project check, configured by the operator, never by a PR. */
function localRequiredCheck(repo: Repo, branch: string): RequiredCheck | null {
  const raw = process.env.CODEDEN_LOCAL_REQUIRED_CI?.trim();
  if (!raw) return null;
  const policy = JSON.parse(raw) as {
    repository?: unknown;
    branch?: unknown;
    name?: unknown;
    appId?: unknown;
  } | null;
  if (
    !policy ||
    typeof policy.repository !== "string" ||
    !/^[^/\s]+\/[^/\s]+$/.test(policy.repository) ||
    typeof policy.branch !== "string" ||
    !policy.branch.trim() ||
    typeof policy.name !== "string" ||
    !policy.name.trim() ||
    typeof policy.appId !== "number" ||
    !Number.isSafeInteger(policy.appId) ||
    policy.appId < 1
  ) {
    throw new Error("Invalid CODEDEN_LOCAL_REQUIRED_CI policy");
  }
  if (
    policy.repository.toLowerCase() !== `${repo.owner}/${repo.repo}`.toLowerCase() ||
    policy.branch !== branch
  ) {
    return null;
  }
  return { name: policy.name, appId: policy.appId };
}

function rulesUnavailableOnPlan(error: unknown): boolean {
  if (!(error instanceof Error) || !("status" in error) || error.status !== 403) {
    return false;
  }
  const response = (error as { response?: { data?: { message?: unknown } } }).response;
  return (
    (response?.data?.message ?? error.message) ===
    "Upgrade to GitHub Pro or make this repository public to enable this feature."
  );
}

/** Never infer absent required contexts from the list of runs alone. */
export async function readRequiredCiBlocker(
  client: GithubClient,
  repo: Repo,
  number: number,
  head: string,
): Promise<string | null> {
  const data = await client.graphql<{ repository: { pullRequest: ProtectedPull | null } | null }>(
    `query RequiredCiBase($owner: String!, $repo: String!, $number: Int!) {
      repository(owner: $owner, name: $repo) {
        pullRequest(number: $number) {
          headRefOid baseRefName state isDraft
          baseRef {
            branchProtectionRule {
              requiresStatusChecks requiredStatusCheckContexts
              requiredStatusChecks { context app { databaseId } }
            }
            refUpdateRule { requiredStatusCheckContexts }
          }
        }
      }
    }`,
    { ...repo, number },
  );
  const pr = data.repository?.pullRequest;
  if (
    pr?.headRefOid !== head ||
    pr.state !== "OPEN" ||
    pr.isDraft ||
    !pr.baseRef ||
    !pr.baseRefName
  )
    return "Could not verify required GitHub CI on an open, non-draft pull request at this head";
  if (pr.baseRef.branchProtectionRule === undefined || pr.baseRef.refUpdateRule === undefined)
    return "Could not verify GitHub classic branch protection";
  const visibleContexts = pr.baseRef.refUpdateRule?.requiredStatusCheckContexts ?? [];
  const classic = pr.baseRef.branchProtectionRule;
  if (
    visibleContexts.some(
      (name) =>
        !name ||
        !classic?.requiresStatusChecks ||
        !classic.requiredStatusCheckContexts?.includes(name),
    )
  )
    return "Could not verify the source of classic GitHub required checks";
  return branchCiBlocker(client, repo, pr.baseRefName, head, classic);
}

export async function branchCiBlocker(
  client: GithubClient,
  repo: Repo,
  branch: string,
  head: string,
  classic: NonNullable<ProtectedPull["baseRef"]>["branchProtectionRule"],
) {
  const configured = localRequiredCheck(repo, branch);
  return client.run(async (gh) => {
    const rules = await gh
      .paginate("GET /repos/{owner}/{repo}/rules/branches/{branch}", {
        ...repo,
        branch,
        per_page: 100,
      })
      .catch((error: unknown) => {
        // This specific GitHub response declares the ruleset feature unavailable, not
        // a generic auth error. Do not fall back unless there is a pinned local check.
        if (!configured || !rulesUnavailableOnPlan(error)) throw error;
        return [];
      });
    const required = branchRequiredChecks(rules, classic);
    if (configured) required.push(configured);
    if (!required.length) return null;
    const [runs, statuses] = await Promise.all([
      gh.paginate(gh.rest.checks.listForRef, {
        ...repo,
        ref: head,
        per_page: 100,
        filter: "latest",
      }),
      gh.paginate(gh.rest.repos.listCommitStatusesForRef, { ...repo, ref: head, per_page: 100 }),
    ]);
    return requiredCiBlocker(required, head, [
      ...runs.map((run) => ({
        name: run.name,
        appId: run.app?.id ?? null,
        kind: "check" as const,
        head: run.head_sha,
        id: run.id,
        result: run.status === "completed" ? (run.conclusion ?? "unknown") : "pending",
      })),
      ...statuses.map((status) => ({
        name: status.context,
        appId: null,
        kind: "status" as const,
        head, // REST list is explicitly pinned to the commit SHA.
        id: status.id,
        result: status.state,
      })),
    ]);
  });
}
