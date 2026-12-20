import { expect, it } from "vitest";
import { reportIssue } from "../src/git/verify-report";

it.each([
  ['"SHA": abc está velho', "stale_sha"],
  ["Resultado: FAIL", "failed"],
  ["Resultado: DECISAO_PRODUTO", "product"],
  ["QA real: BLOQUEADO_INFRA", "blocked"],
  ["QA Web: NAO_EXECUTADO", "missing_qa"],
  ["faltou título", "format"],
])("classifies %s without treating a missing test as formatting", (text, kind) => {
  expect(reportIssue(text)).toBe(kind);
});
