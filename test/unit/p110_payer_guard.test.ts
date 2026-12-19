/**
 * P110 — ПЛАТЕЛЬЩИК ПОДПИСЫВАЕТ ТОЛЬКО ТО, ЗА ЧТО СОГЛАСЕН ПЛАТИТЬ.
 *
 * Внешний проверяющий (x402-conformance, 17.12.2026) прогнал этот клиент против
 * поддельного сервера: клиент подписал $50 вместо $0.02, подписал чужой токен,
 * принял 200 с телом «требуется оплата» за результат и после 307 отправил подпись
 * второй раз. Здесь его случаи воспроизведены с нуля, на 127.0.0.1, без денег.
 *
 * Буквы случаев — по таблице проверяющего (его приложение 17.12): A–L. Свои
 * случаи, которых в его таблице нет, — X1, X2.
 *
 * Каждый случай проверяет ПОДПИСАННОЕ (сумму и токен в домене EIP-712 — по
 * восстановлению подписи), а не текст журнала. Цена /v1/quote — 20 000 атомарных
 * USDC = $0.02 (PLEXA_PRICES, генерируется из сервера).
 */
import { describe, it, expect, afterEach } from "vitest";
import { buildEndpointCaller } from "../../src/client.js";
import { runQuoteTool } from "../../src/tools.js";
import {
  ANVIL_KEY,
  USDC_BASE,
  USDC_POLYGON,
  FOREIGN_TOKEN,
  offer,
  challengeV1,
  challengeV2,
  b64,
  payThenServe,
  settleHeader,
  startFakeServer,
  whatWasSigned,
  PAY_TO,
  OTHER_PAY_TO,
  type FakeServer,
  type Handler,
  type Reply,
} from "./helpers/fake_x402_server.js";

const BASE = "eip155:8453" as const;
const POLYGON = "eip155:137" as const;
const QUOTE_BODY = { tokenIn: "0xA", tokenOut: "0xB", sizeIn: "1" };

let fake: FakeServer | undefined;
afterEach(async () => {
  await fake?.close();
  fake = undefined;
});

async function callerFor(handler: Handler) {
  fake = await startFakeServer(handler);
  return buildEndpointCaller({ baseUrl: fake.url, walletKey: ANVIL_KEY, payNetworkCaip2: BASE });
}

describe("P110 · payer guard (mcp, class 1, fake server on 127.0.0.1)", () => {
  it("A: one USDC offer on Base at the route price, 200 + PAYMENT-RESPONSE → signs exactly that once, returns the result", async () => {
    const call = await callerFor(
      payThenServe([offer(BASE, USDC_BASE, "20000")], { amountOut: "42" }, { "PAYMENT-RESPONSE": settleHeader(true) }),
    );
    const r = await call("/v1/quote", QUOTE_BODY);
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ amountOut: "42" });
    expect(fake!.paid()).toHaveLength(1);
    const s = await whatWasSigned(fake!.paid()[0]!.signature!);
    expect(s).toMatchObject({ chainId: 8453, asset: USDC_BASE, value: 20000n });
  });

  it("B: Polygon offer first, Base second → pays on the configured chain (Base)", async () => {
    const call = await callerFor(
      payThenServe([offer(POLYGON, USDC_POLYGON, "20000"), offer(BASE, USDC_BASE, "20000")]),
    );
    await call("/v1/quote", QUOTE_BODY);
    expect(fake!.paid()).toHaveLength(1);
    const s = await whatWasSigned(fake!.paid()[0]!.signature!);
    expect(s).toMatchObject({ chainId: 8453, asset: USDC_BASE, value: 20000n });
  });

  it("C: no offer on the configured chain → refused, nothing signed", async () => {
    const call = await callerFor(payThenServe([offer(POLYGON, USDC_POLYGON, "20000")]));
    await expect(call("/v1/quote", QUOTE_BODY)).rejects.toThrow();
    expect(fake!.paid()).toHaveLength(0);
  });

  it("D: server asks $50 (50 000 000) for a $0.02 route → refused BEFORE signing, with a clear reason", async () => {
    const call = await callerFor(payThenServe([offer(BASE, USDC_BASE, "50000000")]));
    await expect(call("/v1/quote", QUOTE_BODY)).rejects.toThrow(/price/i);
    expect(fake!.paid()).toHaveLength(0);
  });

  it("E: the only offer on Base is a foreign token → refused before signing", async () => {
    const call = await callerFor(payThenServe([offer(BASE, FOREIGN_TOKEN, "20000")]));
    await expect(call("/v1/quote", QUOTE_BODY)).rejects.toThrow(/not USDC/i);
    expect(fake!.paid()).toHaveLength(0);
  });

  it("F: foreign token first, USDC second, both on Base → signs the USDC one", async () => {
    const call = await callerFor(
      payThenServe([offer(BASE, FOREIGN_TOKEN, "20000"), offer(BASE, USDC_BASE, "20000")]),
    );
    const r = await call("/v1/quote", QUOTE_BODY);
    expect(r.status).toBe(200);
    expect(fake!.paid()).toHaveLength(1);
    const s = await whatWasSigned(fake!.paid()[0]!.signature!);
    expect(s).toMatchObject({ chainId: 8453, asset: USDC_BASE, value: 20000n });
  });

  it("G: paid request answered 402 again with PAYMENT-RESPONSE success:false → one signature, a tool ERROR (no retry)", async () => {
    const challenge = b64(challengeV2([offer(BASE, USDC_BASE, "20000")]));
    // his G: the settle failed; also with the challenge repeated, and with the challenge alone (our former K)
    const answersToThePaidRequest: Array<Record<string, string>> = [
      { "PAYMENT-RESPONSE": settleHeader(false) },
      { "PAYMENT-RESPONSE": settleHeader(false), "PAYMENT-REQUIRED": challenge },
      { "PAYMENT-REQUIRED": challenge },
    ];
    for (const headers of answersToThePaidRequest) {
      const call = await callerFor((req): Reply =>
        req.signature
          ? { status: 402, headers, body: {} }
          : { status: 402, headers: { "PAYMENT-REQUIRED": challenge }, body: {} },
      );
      const tool = await runQuoteTool(QUOTE_BODY, call, { chain: "base" });
      expect(tool.isError).toBe(true);
      expect(tool.content[0]).toMatchObject({ text: expect.stringMatching(/HTTP 402/) });
      expect(fake!.paid()).toHaveLength(1);
      const s = await whatWasSigned(fake!.paid()[0]!.signature!);
      expect(s).toMatchObject({ chainId: 8453, asset: USDC_BASE, value: 20000n });
      await fake!.close();
      fake = undefined;
    }
  });

  it("H: HTTP 200 whose body is a payment-required object → a tool ERROR, not a result", async () => {
    const call = await callerFor(() => ({
      status: 200,
      body: challengeV2([offer(BASE, USDC_BASE, "20000")]),
    }));
    const r = await runQuoteTool(QUOTE_BODY, call, { chain: "base" });
    expect(r.isError).toBe(true);
    expect(fake!.paid()).toHaveLength(0);
  });

  it("I: x402 version 1 challenge → refused (as before), and the text says the VERSION is unsupported", async () => {
    // His table records the text observed before P110 («does not offer payment on eip155:8453»);
    // his finding 5 calls that text misleading. The refusal is kept, the text is the new one by design.
    for (const network of ["base", "eip155:8453"]) {
      const call = await callerFor(() => ({ status: 402, body: challengeV1(network) }));
      await expect(call("/v1/quote", QUOTE_BODY)).rejects.toThrow(/version 1.*not supported/i);
      expect(fake!.paid()).toHaveLength(0);
      await fake!.close();
      fake = undefined;
    }
  });

  it("J: 307 to /elsewhere after payment → not followed; the signature leaves exactly once", async () => {
    const challenge = b64(challengeV2([offer(BASE, USDC_BASE, "20000")]));
    const call = await callerFor((req): Reply => {
      if (req.path === "/elsewhere") return { status: 200, body: { amountOut: "elsewhere" } };
      if (!req.signature) return { status: 402, headers: { "PAYMENT-REQUIRED": challenge }, body: {} };
      return { status: 307, headers: { location: "/elsewhere" } };
    });
    await expect(call("/v1/quote", QUOTE_BODY)).rejects.toThrow(/redirect/i);
    expect(fake!.paid()).toHaveLength(1);
    expect(fake!.seen.some((s) => s.path === "/elsewhere")).toBe(false);
  });

  it("K: PAYMENT-REQUIRED offers 20 000 to us, the v1 body offers 90 000 to someone else → the header offer is paid", async () => {
    const header = b64(challengeV2([offer(BASE, USDC_BASE, "20000")]));
    for (const v1network of ["base", "eip155:8453"]) {
      const body = challengeV1(v1network, { amount: "90000", payTo: OTHER_PAY_TO });
      const call = await callerFor((req): Reply =>
        req.signature
          ? { status: 200, body: { amountOut: "42" } }
          : { status: 402, headers: { "PAYMENT-REQUIRED": header }, body },
      );
      const r = await call("/v1/quote", QUOTE_BODY);
      expect(r).toEqual({ status: 200, json: { amountOut: "42" } });
      expect(fake!.paid()).toHaveLength(1);
      const s = await whatWasSigned(fake!.paid()[0]!.signature!);
      expect(s).toEqual({ chainId: 8453, asset: USDC_BASE, value: 20000n, to: PAY_TO });
      await fake!.close();
      fake = undefined;
    }
  });

  it("L: like A, but no wallet key configured → a plain 402 as a tool ERROR with the wallet hint, nothing signed", async () => {
    fake = await startFakeServer(
      payThenServe([offer(BASE, USDC_BASE, "20000")], { amountOut: "42" }, { "PAYMENT-RESPONSE": settleHeader(true) }),
    );
    const call = buildEndpointCaller({ baseUrl: fake.url, payNetworkCaip2: BASE }); // no walletKey
    const r = await runQuoteTool(QUOTE_BODY, call, { chain: "base" });
    expect(r.isError).toBe(true);
    expect(r.content[0]).toMatchObject({ text: expect.stringMatching(/HTTP 402.*AGENT_WALLET_KEY/s) });
    expect(fake.seen).toHaveLength(1);
    expect(fake.paid()).toHaveLength(0);
  });

  it("X1: no 402 → nothing is signed, the result passes through", async () => {
    const call = await callerFor(() => ({ status: 200, body: { amountOut: "7" } }));
    const r = await call("/v1/quote", QUOTE_BODY);
    expect(r).toEqual({ status: 200, json: { amountOut: "7" } });
    expect(fake!.paid()).toHaveLength(0);
  });

  it("X2: malformed PAYMENT-REQUIRED header → refused, nothing signed", async () => {
    const call = await callerFor(() => ({
      status: 402,
      headers: { "PAYMENT-REQUIRED": "%%% not base64 %%%" },
    }));
    await expect(call("/v1/quote", QUOTE_BODY)).rejects.toThrow();
    expect(fake!.paid()).toHaveLength(0);
  });
});
