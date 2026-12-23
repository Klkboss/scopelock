import type { ChatMessage, LlmClient } from "../src/lib/llm";
import { LlmError } from "../src/lib/llm";

/** A fake model that returns scripted replies in order (or throws scripted errors). */
export function scriptedLlm(replies: (string | Error)[]): LlmClient & { calls: ChatMessage[][] } {
  const calls: ChatMessage[][] = [];
  let i = 0;
  return {
    name: "fake",
    model: "fake-model",
    calls,
    async complete(messages) {
      calls.push(messages);
      const next = replies[Math.min(i, replies.length - 1)];
      i++;
      if (next instanceof Error) throw next;
      return next;
    },
  };
}

export function httpError(status: number, retryAfterMs?: number): LlmError {
  return new LlmError(`The AI service returned HTTP ${status}.`, status, retryAfterMs);
}

/** A sleep that records each wait instead of waiting. */
export function fakeSleep(): ((ms: number) => Promise<void>) & { waits: number[] } {
  const waits: number[] = [];
  return Object.assign(async (ms: number) => void waits.push(ms), { waits });
}

export const json = (o: unknown) => JSON.stringify(o);
