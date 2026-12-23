import { connection } from "next/server";
import { getLlm } from "@/lib/server";

export async function GET() {
  // Answer per request, so the status reflects the server's current environment, not the build's.
  await connection();
  const llm = getLlm();
  return Response.json({ ok: true, ai: llm ? "configured" : "not_configured", mode: llm ? "model+rules" : "rules-only" });
}
