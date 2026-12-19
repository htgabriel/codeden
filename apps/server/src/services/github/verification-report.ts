import type { Octokit } from "@octokit/rest";
import { badRequest } from "../errors";

export const VERIFICATION_VALIDATOR = "scripts/git/verificacao.mjs";

/** Detect the repository's own contract without treating an unavailable read as an exemption. */
export async function hasVerificationValidator(
  api: Octokit,
  repo: { owner: string; repo: string },
  ref: string,
): Promise<boolean> {
  try {
    await api.rest.repos.getContent({ ...repo, ref, path: VERIFICATION_VALIDATOR });
    return true;
  } catch (error) {
    if ((error as { status?: unknown } | null)?.status === 404) return false;
    throw error;
  }
}

/** Preflight only: the repository's own validator and CI still enforce the full report. */
export function assertVerificationMarkers(body = ""): void {
  const lines = body.split(/\r?\n/);
  const start = "<!-- verificacao:inicio -->";
  const end = "<!-- verificacao:fim -->";
  if (
    lines.filter((line) => line === start).length !== 1 ||
    lines.filter((line) => line === end).length !== 1 ||
    lines.indexOf(end) <= lines.indexOf(start) + 1
  ) {
    throw badRequest(
      `Include the repository's actual verification report between one ${start} and one ${end}, on separate lines, and validate it with node ${VERIFICATION_VALIDATOR} --body-file. No PR was opened or updated.`,
      "revert_verification_required",
    );
  }
}
