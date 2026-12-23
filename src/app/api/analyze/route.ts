import { analyzeRequest } from "@/lib/analyze";
import { getLlm, jsonError, rateLimited, readJson } from "@/lib/server";
import { AnalyzeBodySchema, MAX_REQUEST_CHARS } from "@/lib/types";

export const maxDuration = 60;

export async function POST(request: Request) {
  if (rateLimited(request)) return jsonError(429, "Too many requests. Wait a minute and try again.");
  let body: unknown;
  try {
    body = await readJson(request);
  } catch {
    return jsonError(400, "Send JSON like {\"text\": \"...\"}.");
  }
  const parsed = AnalyzeBodySchema.safeParse(body);
  if (!parsed.success) {
    const tooLong = parsed.error.issues.some((i) => i.code === "too_big");
    return jsonError(400, tooLong ? `Keep the request under ${MAX_REQUEST_CHARS} characters.` : parsed.error.issues[0].message);
  }
  try {
    const analysis = await analyzeRequest(parsed.data.text, { llm: getLlm() });
    return Response.json(analysis);
  } catch (err) {
    // Log the error type only, never the client's text.
    console.error("analyze failed:", (err as Error).name);
    return jsonError(500, "Something went wrong while analysing the request.");
  }
}
