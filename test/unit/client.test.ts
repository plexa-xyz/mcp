import { describe, it, expect, afterEach, vi } from "vitest";
import { buildEndpointCaller } from "../../src/client.js";

// Well-known Anvil test key (NOT a real funded wallet) — only to exercise the
// account-derivation + scheme-registration path without throwing.
const ANVIL_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";

const origFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = origFetch;
  vi.restoreAllMocks();
});

function stubFetch(status: number, body: unknown, jsonable = true) {
  globalThis.fetch = vi.fn(async () =>
    new Response(jsonable ? JSON.stringify(body) : "<<not json>>", {
      status,
      headers: { "content-type": jsonable ? "application/json" : "text/plain" },
    }),
  ) as unknown as typeof fetch;
}

describe("buildEndpointCaller", () => {
  it("without a wallet key, passes through status + parsed JSON (incl. 402)", async () => {
    stubFetch(402, { error: "payment required" });
    const call = buildEndpointCaller({ baseUrl: "https://api.getplexa.com" });
    const r = await call("/v1/quote", { tokenIn: "0xA" });
    expect(r.status).toBe(402);
    expect(r.json).toEqual({ error: "payment required" });
  });

  it("returns json:null when the body is not JSON (does not throw)", async () => {
    stubFetch(502, null, false);
    const call = buildEndpointCaller({ baseUrl: "https://api.getplexa.com" });
    const r = await call("/v1/quote", {});
    expect(r.status).toBe(502);
    expect(r.json).toBeNull();
  });

  it("with a wallet key, derives the payer and passes a 200 through unpaid", async () => {
    stubFetch(200, { amountOut: "42" });
    const call = buildEndpointCaller({
      baseUrl: "https://api.getplexa.com",
      walletKey: ANVIL_KEY,
      payNetworkCaip2: "eip155:8453",
    });
    const r = await call("/v1/quote", { tokenIn: "0xA", tokenOut: "0xB", sizeIn: "1" });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ amountOut: "42" });
  });

  it("posts to the right URL with JSON content-type", async () => {
    const fetchSpy = vi.fn(async (..._args: unknown[]) =>
      new Response("{}", { status: 200, headers: { "content-type": "application/json" } }),
    );
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    const call = buildEndpointCaller({ baseUrl: "https://api.getplexa.com" });
    await call("/v1/pretrade/check", { token: "0xT" });
    const [url, init] = fetchSpy.mock.calls[0] as [string, any];
    expect(url).toBe("https://api.getplexa.com/v1/pretrade/check");
    expect((init as any).method).toBe("POST");
    expect((init as any).headers["content-type"]).toBe("application/json");
    expect(JSON.parse((init as any).body)).toEqual({ token: "0xT" });
  });
});
