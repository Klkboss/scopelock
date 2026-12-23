/**
 * Minimal client for Adaption's hosted models, which use the OpenAI-compatible
 * chat completions format: POST {base}/chat/completions with a Bearer key.
 *
 * The key never leaves the server. Request text is never logged here.
 */

export const DEFAULT_ADAPTION_BASE = "https://api.prod.adaptionlabs.ai/api/v1";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmClient {
  readonly name: string;
  /** The model id alone, safe to show to users. */
  readonly model: string;
  /** timeoutMs shortens the client's own timeout for this call (never lengthens it). */
  complete(messages: ChatMessage[], opts?: { maxTokens?: number; timeoutMs?: number }): Promise<string>;
}

export class LlmError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    /** From a Retry-After header, when the service sent one. */
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "LlmError";
  }
}

export interface AdaptionConfig {
  apiKey: string;
  model: string;
  baseUrl?: string;
  timeoutMs?: number;
}

export function adaptionConfigFromEnv(env: Record<string, string | undefined> = process.env): AdaptionConfig | null {
  const apiKey = env.ADAPTION_API_KEY?.trim();
  const model = env.ADAPTION_MODEL?.trim();
  if (!apiKey || !model) return null;
  return {
    apiKey,
    model,
    baseUrl: env.ADAPTION_API_BASE?.trim() || DEFAULT_ADAPTION_BASE,
    timeoutMs: Number(env.LLM_TIMEOUT_MS) || 30000,
  };
}

export function createAdaptionClient(config: AdaptionConfig, fetchImpl: typeof fetch = fetch): LlmClient {
  const base = (config.baseUrl ?? DEFAULT_ADAPTION_BASE).replace(/\/+$/, "");
  // Some models reject response_format; after the first refusal, stop sending it.
  let jsonModeSupported = true;

  async function call(messages: ChatMessage[], maxTokens: number, jsonMode: boolean, timeoutMs: number): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchImpl(`${base}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: config.model,
          messages,
          temperature: 0,
          max_tokens: maxTokens,
          ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
        }),
        signal: controller.signal,
      });
    } catch (err) {
      if ((err as Error).name === "AbortError") throw new LlmError("The AI step timed out.");
      throw new LlmError("Could not reach the AI service.");
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    name: `adaption:${config.model}`,
    model: config.model,
    async complete(messages, opts) {
      const maxTokens = opts?.maxTokens ?? 2500;
      const timeoutMs = Math.min(config.timeoutMs ?? 30000, opts?.timeoutMs ?? Infinity);
      let res = await call(messages, maxTokens, jsonModeSupported, timeoutMs);
      if (res.status === 400 && jsonModeSupported) {
        jsonModeSupported = false;
        res = await call(messages, maxTokens, false, timeoutMs);
      }
      if (!res.ok) {
        throw new LlmError(`The AI service returned HTTP ${res.status}.`, res.status, parseRetryAfter(res.headers.get("retry-after")));
      }
      const data = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
      const content = data.choices?.[0]?.message?.content;
      if (typeof content !== "string" || !content.trim()) {
        throw new LlmError("The AI service returned an empty reply.");
      }
      return content;
    },
  };
}

/** Retry-After is either seconds ("3") or an HTTP date. Returns milliseconds to wait, or undefined. */
export function parseRetryAfter(value: string | null, now: number = Date.now()): number | undefined {
  if (!value) return undefined;
  const v = value.trim();
  if (/^\d+$/.test(v)) return Number(v) * 1000;
  const at = Date.parse(v);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

/** Pulls the first JSON object out of a model reply, tolerating ```json fences and stray prose. */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("No JSON object in the reply.");
  return JSON.parse(body.slice(start, end + 1));
}
