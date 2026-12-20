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
export async function verifyReport(cwd: string, base: string, body: string, title: string) {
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
    if (hash === futja) {
      const files = {
        "validate-pr-body": "2c2925446df32688e5a337fe6524038ae02f994f49fd91c3f4808d68b57c04fd",
        "ai-attribution": "c1195f94cf1b6b2abc2a03d2344fdc0a4f3dcad1525537b805bed84fdd08eea1",
        "validate-commit-messages":
          "46c935717709117da74ea79525807cf75a2b0f83910a0056c691a32e8c022e5e",
        "rodape-sessao": "94d33a1d59593a7dfc92b8ff58e3eb61f5cfc857da3181000bc2a66542a7e364",
      };
      for (const [name, pin] of Object.entries(files)) {
        const path = `scripts/git/${name}.mjs`;
        const source = await blob(path);
        if (createHash("sha256").update(source).digest("hex") !== pin)
          throw new CommandError(
            "unknown_validator",
            "Attribution contract changed; review it before publishing.",
          );
        await writeFile(join(dir, path), source);
      }
      const options = {
        cwd,
        env: childEnv({ ELECTRON_RUN_AS_NODE: "1", NODE_OPTIONS: "" }),
        timeout: 8000,
        windowsHide: true,
      };
      try {
        await promisify(execFile)(
          process.execPath,
          [join(dir, "scripts/git/validate-pr-body.mjs"), "--title", title, "--body-file", report],
          options,
        );
        await promisify(execFile)(
          process.execPath,
          [join(dir, "scripts/git/validate-commit-messages.mjs"), base],
          options,
        );
      } catch (error) {
        const blocker = /BLOCKER|atribuição/i.test(String((error as { stderr?: string }).stderr));
        throw new CommandError(
          blocker ? "ai_attribution" : "attribution_check_failed",
          blocker
            ? "PR or commit failed AI attribution policy. Check the project identity rules."
            : "Could not verify commit and PR attribution. Run the repository validators locally.",
        );
      }
    }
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
