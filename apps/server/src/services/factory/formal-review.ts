import type { ReviewVerdict } from "@codeden/contracts";
import type { Octokit } from "@octokit/rest";
import { resolveVerifiedReviewThreads } from "../github/verified-review-threads";

type Repo = { owner: string; repo: string };

export function formalReviewRepository(repo: Repo): boolean {
  const target = `${repo.owner}/${repo.repo}`.toLowerCase();
  return (process.env.CODEDEN_FORMAL_REVIEW_REPO ?? "")
    .split(",")
    .some((entry) => entry.trim().toLowerCase() === target);
}

const draftMarker = "<!-- codeden-requested-draft-review -->";
const formalStates = ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"];

export async function latestFormalReview(
  client: Octokit,
  repo: Repo,
  number: number,
  sha: string,
  login: string,
  draftFeedback = false,
) {
  const reviews = await client.paginate(client.rest.pulls.listReviews, {
    ...repo,
    pull_number: number,
    per_page: 100,
  });
  return reviews
    .filter(
      (r) =>
        r.user?.login.toLowerCase() === login &&
        r.commit_id === sha &&
        (formalStates.includes(r.state) ||
          (draftFeedback && r.state === "COMMENTED" && r.body?.startsWith(draftMarker))),
    )
    .at(-1);
}

export async function hasFormalReview(
  client: Octokit,
  repo: Repo,
  number: number,
  sha: string,
  login: string,
  draftFeedback = false,
): Promise<boolean> {
  return Boolean(await latestFormalReview(client, repo, number, sha, login, draftFeedback));
}

export function checkApproval(verdict: ReviewVerdict) {
  if (
    verdict.verdict === "approve" &&
    (verdict.blockers !== undefined ||
      !verdict.vision.aligned ||
      (!verdict.tests.adequate && !verdict.tests.notNeeded) ||
      verdict.criteria.some((criterion) => !criterion.met) ||
      verdict.security.concerns.length > 0 ||
      verdict.inlineComments?.some((finding) => finding.blocking === true))
  ) {
    throw new Error("Approval has unresolved blocking findings");
  }
}

/** The caller has already pinned the verdict to this exact commit. */
export async function submitFormalReview(
  client: Octokit,
  repo: Repo,
  number: number,
  sha: string,
  verdict: ReviewVerdict,
  options?: {
    requestedAtBase: string;
    draftFeedback?: boolean;
    reconsider?: { previousId: number; requestId: number };
  },
): Promise<void> {
  checkApproval(verdict);
  const reviewer = process.env.CODEDEN_FORMAL_REVIEW_LOGIN?.trim().toLowerCase();
  if (!reviewer) throw new Error("Configure the expected GitHub reviewer login");
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("Missing exact reviewed GitHub commit");
  const login = (await client.rest.users.getAuthenticated()).data.login.toLowerCase();
  if (login !== reviewer)
    throw new Error("The review credential belongs to a different GitHub account");

  const params = { ...repo, pull_number: number };
  const pr = (await client.rest.pulls.get(params)).data;
  if (
    pr.state !== "open" ||
    Boolean(pr.draft) !== Boolean(options?.draftFeedback) ||
    pr.head.sha !== sha
  )
    throw new Error("GitHub pull request moved or is not open for review");
  if (pr.user?.login.toLowerCase() === login)
    throw new Error("The reviewer must be different from the pull request author");

  if (
    options &&
    (pr.base.sha !== options.requestedAtBase ||
      !(pr.requested_reviewers ?? []).some((user) => user.login.toLowerCase() === login))
  ) {
    throw new Error("The PR base or reviewer assignment changed");
  }

  const event = options?.draftFeedback
    ? "COMMENT"
    : verdict.verdict === "approve"
      ? "APPROVE"
      : "REQUEST_CHANGES";
  const state =
    event === "COMMENT" ? "COMMENTED" : event === "APPROVE" ? "APPROVED" : "CHANGES_REQUESTED";
  // Re-read after a network failure or restart before sending anything again.
  const last = await latestFormalReview(client, repo, number, sha, login, options?.draftFeedback);
  const renewed = options?.reconsider;
  if (renewed) {
    if (
      options?.draftFeedback ||
      last?.id !== renewed.previousId ||
      last?.state !== "CHANGES_REQUESTED"
    )
      throw new Error("Prior blocking review changed");
  } else if (options && last) return;
  const resolveVerified = async () => {
    // Request-only reviews lack verified prior-thread context and must not resolve threads.
    if (!options && event === "APPROVE" && verdict.verifiedThreads?.length)
      await resolveVerifiedReviewThreads(client, repo, number, sha, login, verdict.verifiedThreads);
  };
  if (!renewed && last?.state === state) return resolveVerified();
  if (last?.state === "DISMISSED" || (!renewed && last && event === "APPROVE"))
    throw new Error("An existing review on this commit needs a human decision");

  // GitHub keeps blocking findings on the changed lines; don't duplicate them in the summary.
  const findings = verdict.inlineComments ?? [];
  const point = ({ path, line, body }: (typeof findings)[number]) =>
    `- \`${path.replaceAll("`", "'")}:${line}\` — ${body.trim().replace(/\s+/g, " ")}`;
  const label =
    verdict.verdict === "approve"
      ? event === "COMMENT"
        ? "Sem bloqueios"
        : "Aprovado"
      : "Pede ajustes";
  const body = [
    ...(event === "COMMENT" ? [draftMarker] : []),
    `**${event === "COMMENT" ? "Rascunho · " : ""}${label}** · \`${sha.slice(0, 7)}\``,
    verdict.summary.trim(),
    ...(renewed
      ? [`Reavaliação do parecer #${renewed.previousId} · pedido ${renewed.requestId}`]
      : []),
    ...(event === "COMMENT" ? ["Feedback de rascunho, sem aprovação de merge."] : []),
  ];
  const draftBlockers =
    event === "COMMENT" && verdict.verdict !== "approve"
      ? findings.filter((finding) => finding.blocking !== false)
      : [];
  if (draftBlockers.length) body.push(`**Bloqueios**\n${draftBlockers.map(point).join("\n")}`);
  const suggestions = findings.filter(
    (finding) => verdict.verdict === "approve" || finding.blocking === false,
  );
  if (suggestions.length)
    body.push(`**Sugestões opcionais**\n${suggestions.map(point).join("\n")}`);
  const created = (
    await client.rest.pulls.createReview({
      ...params,
      commit_id: sha,
      event,
      body: body.join("\n\n"),
      comments:
        event !== "REQUEST_CHANGES"
          ? []
          : verdict.inlineComments
              ?.filter((finding) => finding.blocking !== false)
              .map(({ blocking: _blocking, ...comment }) => comment),
    })
  ).data;
  if (
    created.user?.login.toLowerCase() !== login ||
    created.commit_id !== sha ||
    created.state !== state
  )
    throw new Error("GitHub did not confirm the expected review");
  await resolveVerified();
}
