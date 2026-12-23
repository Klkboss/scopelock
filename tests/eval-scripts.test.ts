import { describe, expect, it } from "vitest";
import { rerunWhenBusy } from "../scripts/common";

const BUSY = "busy";
const scripted = (results: string[][]) => {
  let i = 0;
  return async () => ({ warnings: results[Math.min(i++, results.length - 1)] });
};

describe("rerunWhenBusy (eval scripts)", () => {
  it("pauses and reruns a rate-limited case until it gets through", async () => {
    const pauses: number[] = [];
    const { result, reruns } = await rerunWhenBusy(scripted([[BUSY], [BUSY], []]), BUSY, async (ms) => void pauses.push(ms));
    expect(result.warnings).toEqual([]);
    expect(reruns).toBe(2);
    expect(pauses).toEqual([30_000, 30_000]);
  });

  it("gives up after 3 reruns and keeps the fallback result", async () => {
    const { result, reruns } = await rerunWhenBusy(scripted([[BUSY]]), BUSY, async () => {});
    expect(reruns).toBe(3);
    expect(result.warnings).toEqual([BUSY]);
  });

  it("does not rerun a case that was not rate limited", async () => {
    const { reruns } = await rerunWhenBusy(scripted([["some other warning"]]), BUSY, async () => {});
    expect(reruns).toBe(0);
  });
});
