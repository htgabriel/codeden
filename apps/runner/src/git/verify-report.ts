import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { CommandError } from "../errors";
import { childEnv } from "../process/env";
import { git } from "./exec";

// Only pinned validators from the default branches. Never execute a PR's script.
const futja = "16ce9e9c72dafe76a72147ca158fd3b8a4700dd80823037d95f188d02376fa7d";
const trusted = new Set([
  futja,
  "4029bf419e72e34187776f8153ada9d3b69cfd35bac00d35b6718a73cd81e4a0",
  "049423e2d341ddbc0f9399b5ba4156473e0964ad347a10d527bb5fca3abd90f0",
]);
export function reportIssue(text: string) {
  if (/DECISAO_PRODUTO/.test(text)) return "product";
  if (/BLOQUEADO_INFRA/.test(text)) return "blocked";
  if (/NAO_EXECUTADO|QA (Web|real|nativo)/i.test(text)) return "missing_qa";
  if (/"SHA".*(velho|histórico|commit deste PR)/i.test(text)) return "stale_sha";
  if (/\bFAIL\b/.test(text)) return "failed";
  return "format";
}
export async function verifyReport(cwd: string, base: string, body: string) {
  const blob = async (path: string) => (await git(cwd, ["show", `${base}:${path}`])).stdout;
  const script = await blob("scripts/git/verificacao.mjs").catch(() => {
    throw new CommandError(
      "verification_base_missing",
      "Fetch the target branch from origin and retry validation against the current base.",
    );
  });
  const hash = createHash("sha256").update(script).digest("hex");
  if (!trusted.has(hash))
    throw new CommandError(
      "unknown_validator",
      "Review changed verification contract before publishing.",
    );
  const dir = await mkdtemp(join(tmpdir(), "codeden-report-"));
  try {
    const file = join(dir, "scripts/git/verificacao.mjs");
    await mkdir(join(dir, "scripts/git"), { recursive: true });
    await writeFile(file, script);
    if (hash === futja) {
      await mkdir(join(dir, ".agente"));
      await writeFile(join(dir, ".agente/projeto.json"), await blob(".agente/projeto.json"));
    }
    const report = join(dir, "body");
    await writeFile(report, body, { mode: 0o600 });
    try {
      await promisify(execFile)(
        process.execPath,
        [file, "--base", base, "--head", "HEAD", "--body-file", report],
        {
          cwd,
          env: childEnv({ ELECTRON_RUN_AS_NODE: "1", NODE_OPTIONS: "" }),
          timeout: 25000,
          windowsHide: true,
        },
      );
    } catch (error) {
      const kind = reportIssue(String((error as { stderr?: string }).stderr ?? ""));
      throw new CommandError(
        `verification_${kind}`,
        "Verification failed (" +
          kind +
          "). Run node scripts/git/verificacao.mjs --body-file <report> against the current commit. Supply actual evidence before publishing.",
      );
    }
    return { verified: true as const };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
