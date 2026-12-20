import type { FactoryItem } from "@codeden/contracts";
export function failedOnlyCi(item: FactoryItem) {
  const failed = item.checks.filter((c) => c.state === "fail");
  return (
    failed.length === 1 &&
    failed[0]?.name === "ci" &&
    (!item.review || item.review.verdict === "approve")
  );
}
