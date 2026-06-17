import { describe, it, expect } from "vitest";
import { runQuoteTool, runPretradeTool, type ToolContext } from "../../src/tools.js";
import type { EndpointCaller } from "../../src/client.js";

/** A fake endpoint caller that records the path+body it was given. */
function recorder(reply: { status: number; json: unknown }) {
  const calls: Array<{ path: string; body: any }> = [];
  const call: EndpointCaller = async (path, body) => {
    calls.push({ path, body });
    return reply;
  };
  return { call, calls };
}

const BASE: ToolContext = { chain: "base" };
const POLY: ToolContext = { chain: "polygon" };

describe("plexa_quote tool (thin adapter)", () => {
  it("posts to /v1/quote and returns the JSON on 200", async () => {
    const { call, calls } = recorder({ status: 200, json: { amountOut: "123", route: { dex: "univ3" } } });
    const r = await runQuoteTool({ tokenIn: "0xA", tokenOut: "0xB", sizeIn: "1.5" }, call, BASE);
    expect(r.isError).toBeFalsy();
    expect(calls[0]!.path).toBe("/v1/quote");
    expect(calls[0]!.body).toEqual({ tokenIn: "0xA", tokenOut: "0xB", sizeIn: "1.5" });
    expect(r.structuredContent).toMatchObject({ amountOut: "123" });
  });

  it("rejects when neither size is provided (no network call)", async () => {
    const { call, calls } = recorder({ status: 200, json: {} });
    const r = await runQuoteTool({ tokenIn: "0xA", tokenOut: "0xB" }, call, BASE);
    expect(r.isError).toBe(true);
    expect(calls.length).toBe(0);
  });

  it("rejects when BOTH sizes are provided (exactly-one rule)", async () => {
    const { call, calls } = recorder({ status: 200, json: {} });
    const r = await runQuoteTool({ tokenIn: "0xA", tokenOut: "0xB", sizeIn: "1", sizeUSD: "5" }, call, BASE);
    expect(r.isError).toBe(true);
    expect(calls.length).toBe(0);
  });

  it("omits chain on base but forwards it on non-base (byte-identical base requests)", async () => {
    const { call, calls } = recorder({ status: 200, json: {} });
    await runQuoteTool({ tokenIn: "0xA", tokenOut: "0xB", sizeUSD: "10" }, call, BASE);
    expect(calls[0]!.body.chain).toBeUndefined();

    await runQuoteTool({ tokenIn: "0xA", tokenOut: "0xB", sizeUSD: "10" }, call, POLY);
    expect(calls[1]!.body.chain).toBe("polygon");
  });

  it("honors a per-call chain override and validates it", async () => {
    const { call, calls } = recorder({ status: 200, json: {} });
    await runQuoteTool({ tokenIn: "0xA", tokenOut: "0xB", sizeUSD: "10", chain: "arbitrum" }, call, BASE);
    expect(calls[0]!.body.chain).toBe("arbitrum");

    const bad = await runQuoteTool({ tokenIn: "0xA", tokenOut: "0xB", sizeUSD: "10", chain: "solana" }, call, BASE);
    expect(bad.isError).toBe(true);
    expect(calls.length).toBe(1); // no call for the bad chain
  });

  it("M6: surfaces an HONEST error on non-2xx (never a clean empty result)", async () => {
    const { call } = recorder({ status: 402, json: { error: "payment required" } });
    const r = await runQuoteTool({ tokenIn: "0xA", tokenOut: "0xB", sizeIn: "1" }, call, BASE);
    expect(r.isError).toBe(true);
    expect((r.content[0] as any).text).toContain("402");
    expect((r.content[0] as any).text).toContain("AGENT_WALLET_KEY");
  });

  it("M6: a thrown caller becomes an honest tool error, not a pass", async () => {
    const call: EndpointCaller = async () => {
      throw new Error("ECONNREFUSED");
    };
    const r = await runQuoteTool({ tokenIn: "0xA", tokenOut: "0xB", sizeIn: "1" }, call, BASE);
    expect(r.isError).toBe(true);
    expect((r.content[0] as any).text).toContain("ECONNREFUSED");
  });
});

describe("plexa_pretrade_check tool (Base-only)", () => {
  it("posts to /v1/pretrade/check with chain:base and returns JSON on 200", async () => {
    const { call, calls } = recorder({ status: 200, json: { verdict: "ok", confidence: "high" } });
    const r = await runPretradeTool({ token: "0xT", sizeUSD: "1000" }, call, BASE);
    expect(r.isError).toBeFalsy();
    expect(calls[0]!.path).toBe("/v1/pretrade/check");
    expect(calls[0]!.body).toEqual({ token: "0xT", sizeUSD: "1000", chain: "base" });
    expect(r.structuredContent).toMatchObject({ verdict: "ok" });
  });

  it("M6: refuses honestly (no paid call) when server is configured non-base", async () => {
    const { call, calls } = recorder({ status: 200, json: {} });
    const r = await runPretradeTool({ token: "0xT" }, call, POLY);
    expect(r.isError).toBe(true);
    expect((r.content[0] as any).text).toContain("Base-only");
    expect(calls.length).toBe(0); // never spent money on a doomed call
  });

  it("M6: surfaces 422 honestly", async () => {
    const { call } = recorder({ status: 422, json: { error: "unsupported token" } });
    const r = await runPretradeTool({ token: "0xT" }, call, BASE);
    expect(r.isError).toBe(true);
    expect((r.content[0] as any).text).toContain("422");
  });
});
