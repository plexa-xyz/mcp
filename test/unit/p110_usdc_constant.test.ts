/**
 * P110 — константы плательщика: USDC каждой сети и цена маршрута.
 *
 * USDC в `chains.ts` взят у Circle (https://developers.circle.com/stablecoins/usdc-contract-addresses,
 * прочитано 2026-12-19) и при запуске сверяется со вторым независимым источником —
 * таблицей `DEFAULT_STABLECOINS` библиотеки @x402/evm. Тест — тот же сторож плюс контроль
 * подделкой (правило 1.10): подменённый адрес обязан останавливать запуск.
 */
import { describe, it, expect } from "vitest";
import { CHAINS } from "../../src/chains.js";
import { PLEXA_PRICES } from "../../src/contract.generated.js";
import {
  assertUsdcMatchesX402Defaults,
  offerProblem,
  usdPriceToAtomic,
  type PayerGuard,
} from "../../src/payer-guard.js";
import { buildEndpointCaller } from "../../src/client.js";
import { ANVIL_KEY, USDC_BASE, offer } from "./helpers/fake_x402_server.js";

describe("P110 · USDC constant checked at startup", () => {
  for (const c of Object.values(CHAINS)) {
    it(`${c.key}: chains.ts USDC equals @x402/evm DEFAULT_STABLECOINS[${c.caip2}]`, () => {
      expect(() => assertUsdcMatchesX402Defaults(c.caip2, c.usdc)).not.toThrow();
    });
  }

  it("control: a tampered USDC address stops the payer from starting", () => {
    expect(() =>
      assertUsdcMatchesX402Defaults("eip155:8453", "0x1111111111111111111111111111111111111111"),
    ).toThrow(/refusing to start the payer/);
    expect(() => assertUsdcMatchesX402Defaults("eip155:1", USDC_BASE)).toThrow(/absent/);
  });

  it("the caller with a wallet refuses to build without a supported CHAIN", () => {
    expect(() => buildEndpointCaller({ baseUrl: "http://127.0.0.1:1", walletKey: ANVIL_KEY })).toThrow(/CHAIN/);
  });
});

describe("P110 · route price and amount parsing", () => {
  it("route prices come from the generated contract: quote 20 000, pretrade 50 000 atomic USDC", () => {
    expect(usdPriceToAtomic(PLEXA_PRICES.quote)).toBe(20000n);
    expect(usdPriceToAtomic(PLEXA_PRICES.pretrade)).toBe(50000n);
    expect(() => usdPriceToAtomic("0.02")).toThrow();
    expect(() => usdPriceToAtomic("$0.0000001")).toThrow();
  });

  const guard: PayerGuard = { network: "eip155:8453", usdc: USDC_BASE, maxAtomic: 20000n, route: "/v1/quote" };
  it("an amount the guard cannot read is refused, not coerced", () => {
    for (const bad of ["", "-1", "1e6", "20000.5", " 20000", "0x4e20"]) {
      expect(offerProblem(offer("eip155:8453", USDC_BASE, bad) as never, guard)).toMatch(/whole number/);
    }
  });
  it("exactly the price passes, one atomic unit above does not", () => {
    expect(offerProblem(offer("eip155:8453", USDC_BASE, "20000") as never, guard)).toBeNull();
    expect(offerProblem(offer("eip155:8453", USDC_BASE, "20001") as never, guard)).toMatch(/above the price/);
  });
  it("a Permit2 offer is refused (only EIP-3009 is signed)", () => {
    const p2 = offer("eip155:8453", USDC_BASE, "20000", { assetTransferMethod: "permit2" });
    expect(offerProblem(p2 as never, guard)).toMatch(/EIP-3009/);
  });
});
