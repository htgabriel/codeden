import { FactoryHoldRequest, FactoryReleaseRequest } from "@codeden/contracts";
import { z } from "zod";
import { defineTool } from "../../define";
import { inspectHold } from "./hold-evidence";
import { asTool, inFactoryProject } from "./shared";

const inspection = {
  evidence: z
    .string()
    .optional()
    .describe("Omit to inspect. Repeat with the returned evidence after reviewing it."),
  prNumber: z.int().positive().optional().describe("Additional related PR if not linked"),
  documents: z
    .array(z.string().regex(/^docs\/(?:[\w-]+\/)*[\w.-]+\.md$/))
    .max(3)
    .optional()
    .describe("Relevant stage docs to read at the PR head"),
};

/** The PM's hold on factory work (§10.1, Held work): keep an issue out of the loop, or let it back. */

/** `factory_hold_issue`: keep an open issue out of the factory loop until it is released. */
export const factoryHoldIssue = defineTool({
  name: "factory_hold_issue",
  description:
    "Park an open issue for an objective operational reason. Supply condition for release and owner. Active work continues. Reviews are scheduled automatically. First inspect with issueNumber. Review live evidence and applicable documents. To confirm pass the returned token in the evidence argument and give a reason. inspection_only means no change. Check held before reporting success. Stale evidence cannot change a hold.",
  roles: ["pm"],
  scope: "project",
  alwaysLoad: true,
  isAvailable: inFactoryProject,
  input: FactoryHoldRequest.extend(inspection),
  handler: async (input, { services, projectId }) =>
    asTool(() =>
      services.factory.decideHold(projectId, input, false, () =>
        inspectHold(services, projectId, input, false),
      ),
    ),
});

/** `factory_release_issue`: let a held issue back into the factory loop. */
export const factoryReleaseIssue = defineTool({
  name: "factory_release_issue",
  description:
    "Release only your own resolved operational hold. Never release human or external holds. Release of a linked technical interruption queues its blocked builder through normal gates. Do not retry separately. Other failed items stay failed. First inspect with issueNumber. Review live evidence and applicable documents. To confirm pass the returned token in the evidence argument and give a reason. inspection_only means no change. Check held before reporting success. Stale evidence cannot change a hold.",
  roles: ["pm"],
  scope: "project",
  alwaysLoad: true,
  isAvailable: inFactoryProject,
  input: FactoryReleaseRequest.extend(inspection),
  handler: async (input, { services, projectId }) =>
    asTool(() =>
      services.factory.decideHold(projectId, input, true, () =>
        inspectHold(services, projectId, input, true),
      ),
    ),
});
