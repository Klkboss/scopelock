import { guardMessage } from "@/lib/guard";
import { getLlm, jsonError, rateLimited, readJson } from "@/lib/server";
import { GuardBodySchema } from "@/lib/types";

export const maxDuration = 60;

export async function POST(request: Request) {
  if (rateLimited(request)) return jsonError(429, "Too many requests. Wait a minute and try again.");
  let body: unknown;
  try {
    body = await readJson(request);
  } catch {
    return jsonError(400, "Send JSON with projectType, brief and message.");
  }
  const parsed = GuardBodySchema.safeParse(body);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0].message);
  try {
    const result = await guardMessage(parsed.data, { llm: getLlm() });
    return Response.json(result);
  } catch (err) {
    console.error("guard failed:", (err as Error).name);
    return jsonError(500, "Something went wrong while checking the message.");
  }
}
