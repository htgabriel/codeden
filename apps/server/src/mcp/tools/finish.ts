import { SessionResult } from "@codeden/contracts";
import { z } from "zod";
import { defineTool } from "../define";
import { currentTurn } from "../transcript";

/** `finish` (§8.3): the structured result of the session's work. */
export const finish = defineTool({
  name: "finish",
  description:
    "Record the result of your assigned work once it is done (or cannot be done): an outcome, a short summary, and optionally changed files, tests run and next steps. Call it once when the task is complete; you can still answer follow-up messages afterwards.",
  roles: ["agent"],
  scope: "session",
  alwaysLoad: true,
  input: SessionResult.omit({ at: true, turnId: true }).extend({
    summary: z.string().min(1).max(4_000).describe("What was done, in a few sentences"),
  }),
  handler: async (input, { services, sessionId }) => {
    const { turnId } = currentTurn(services, sessionId);
    const turn = services.sessionRepo.turn(sessionId, turnId);
    const result = {
      ...input,
      turnId: turn?.status === "running" ? turnId : undefined,
      at: new Date().toISOString(),
    };
    services.sessionRepo.update(sessionId, (s) => ({ ...s, result }));
    return "Result recorded.";
  },
});
