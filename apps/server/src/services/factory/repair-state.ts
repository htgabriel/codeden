import { createHash } from "node:crypto";
import type { FactoryItem, MergeCheck } from "@codeden/contracts";
import type { FactoryPr } from "./github-port";

// Keep only a fingerprint in the item's durable nudge history. In particular,
// neither the PR body nor GitHub annotations belong in the database.
export function repairKey(pr: FactoryPr, failed: MergeCheck[], conflictsWith: string | null) {
  const snapshot = [
    pr.ref.number,
    pr.headSha,
    pr.body.match(/<!-- verificacao:inicio -->[\s\S]*?<!-- verificacao:fim -->/i)?.[0],
    pr.body.match(/^(?:QA:|No visual impact:|## Test results).*$/gim),
    conflictsWith,
    failed.map((c) => [
      c.name,
      c.name === "ci" && pr.failedChecks.length ? [...pr.failedChecks].sort() : c.detail,
    ]),
  ];
  return `repair_state_${createHash("sha256").update(JSON.stringify(snapshot)).digest("hex")}`;
}

const conditions = [
  [
    /billing (?:disabled|unavailable|issue|limit|error)|spending limit|payment required|quota exceeded/i,
    "billing",
  ],
  [
    /bad credentials|authentication failed|missing (?:secret|credentials)|unauthorized|invalid token/i,
    "credentials",
  ],
  [/no (?:available |online )?runners?|runner (?:offline|unavailable)/i, "runner"],
  [
    /device (?:offline|unavailable)|no devices? (?:found|available)|aparelho indisponível/i,
    "device",
  ],
  [/qa (?:em andamento|in progress|running)/i, "qa"],
  [/model (?:usage |rate )?limit/i, "model"],
  [/requer decisão de produto|product decision required/i, "product"],
  [/verifica[cç][aã]o do pr|governance|governan[cç]a|sha antigo/i, "governance"],
  [/lint|biome/i, "lint"],
  [/architect|arquitetura/i, "architecture"],
  [/test|assertion/i, "test"],
  [/TypeError|SyntaxError|ReferenceError|TS\d{4,5}/i, "code"],
] as const;
export function failureClass(message: string) {
  return conditions.find(([re]) => re.test(message))?.[1] ?? "unknown";
}

// Extract known diagnostic phrases only. Annotations may contain secrets,
// malicious instructions and the complete output of arbitrary commands.
export function annotationHint(message: string) {
  const input = message.slice(0, 4096);
  const kind = failureClass(input);
  const excerpt = input.match(
    /\b(?:TS\d{4,5}|EACCES|ENOENT|ECONNREFUSED|AssertionError|TypeError|SyntaxError|ReferenceError|TimeoutError|exit code [1-9]\d?|verificação do PR reprovada|SHA antigo|no devices found)\b/i,
  )?.[0];
  return { kind, excerpt };
}
export function waitReason(
  item: FactoryItem,
  key: string,
  kind: string,
  body: string,
  failed: MergeCheck[],
) {
  if (["billing", "credentials", "runner", "device", "qa", "model", "product"].includes(kind))
    return `External blocker: ${kind}`;
  if (
    failed.every((c) => c.name === "ui_evidence" || c.name === "test_results") &&
    /^QA: (?:running|device unavailable|em andamento|aparelho indisponível)\s*$/im.test(body)
  )
    return "Waiting for QA evidence";
  if (item.attempts > 0 && item.nudges[key]) return "No verified progress since repair";
  return null;
}
