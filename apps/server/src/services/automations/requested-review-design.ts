import { createHash } from "node:crypto";
import { ReviewVerdict } from "@codeden/contracts";
import { checkApproval } from "../factory/formal-review";
import type { ReviewFile } from "./requested-review";

export function verifiedPng(content: string, sha: string) {
  const bytes = Buffer.from(content, "base64");
  if (
    bytes.length > 1024 * 1024 ||
    bytes.length < 33 ||
    bytes.toString("hex", 0, 8) !== "89504e470d0a1a0a" ||
    bytes.toString("ascii", 12, 16) !== "IHDR" ||
    ![bytes.readUInt32BE(16), bytes.readUInt32BE(20)].every((n) => n > 0 && n <= 8000) ||
    createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex") !== sha
  )
    throw new Error("Invalid or oversized PNG for visual review");
  return bytes.toString("base64");
}

// Only a closed set of paired screen exports may exceed the ordinary file cap.
export function designBatches(files: ReviewFile[], limit: number) {
  const manifest = files.find((f) => f.path === "design/tools/figma/arquivo.json");
  const paths = files.map((f) => f.path);
  const screens = files
    .filter((f) => f.pngSha)
    .map((image) => {
      const contract = files.find((f) => f.path === `${image.path.slice(0, -4)}.json`);
      if (
        !/^design\/screens\/[\w.-]+\.png$/.test(image.path) ||
        !image.pngSha ||
        !/^[a-f0-9]{40}$/.test(image.pngSha) ||
        !contract?.patch ||
        contract.pngSha ||
        image.additions ||
        image.deletions
      )
        throw new Error("Expected paired design JSON and PNG");
      return { contract, image: image.path, sha: image.pngSha };
    });
  if (
    !screens.length ||
    screens.length > 24 ||
    new Set(paths).size !== files.length ||
    screens.length * 2 + Number(!!manifest) !== files.length
  )
    throw new Error("Incomplete or mixed visual review");
  const encode = (batch: typeof screens) => JSON.stringify({ paths, manifest, screens: batch });
  const batches: (typeof screens)[] = [];
  for (const screen of screens.sort(
    (a, b) => JSON.stringify(b).length - JSON.stringify(a).length,
  )) {
    const existing = batches.find((b) => b.length < 4 && encode([...b, screen]).length <= limit);
    if (existing) existing.push(screen);
    else if (batches.length < 10 && encode([screen]).length <= limit) batches.push([screen]);
    else throw new Error("Design review exceeds bounded batch capacity");
  }
  return batches.map((batch) => ({ prompt: encode(batch), images: batch.map((s) => s.sha) }));
}

export function mergeDesignReviews(results: ReviewVerdict[]) {
  for (const result of results) checkApproval(result);
  const primary =
    results.find((r) => r.verdict === "reject") ??
    results.find((r) => r.verdict === "request_changes") ??
    results[0];
  if (!primary) throw new Error("Missing design verdict");
  return ReviewVerdict.parse({
    ...primary,
    summary: results.map((r, i) => `Lote ${i + 1}/${results.length} — ${r.summary}`).join("\n\n"),
    criteria: results.flatMap((r) => r.criteria),
    security: { concerns: results.flatMap((r) => r.security.concerns) },
    inlineComments: results.flatMap((r) => r.inlineComments ?? []),
  });
}
