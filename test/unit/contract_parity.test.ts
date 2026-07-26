import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Ajv } from "ajv";
import { runQuoteTool, runPretradeTool } from "../../src/tools.js";
import { CHAINS, chainKeyFrom } from "../../src/chains.js";

/**
 * T-ПАРИТЕТ (W7) — этот пакет НЕ должен отбивать то, что API принимает, и НЕ
 * должен отправлять то, что API отобьёт.
 *
 * W7 (MASTER_RULES v1.5:936-950), дословно: «Инвариант-тест эквивалентности
 * сравнивает ПОЛНЫЙ НАБОР ОГРАНИЧЕНИЙ и ПАРИТЕТ ВЕРДИКТОВ — не набор имён полей
 * и не вложенность. […] Проверять обязательно: type, required, anyOf/oneOf,
 * pattern, enum, min/maxLength, additionalProperties, format — и сверх того
 * ПАРИТЕТ ВЕРДИКТОВ на общем наборе входов, в ОБЕ стороны. ДОКСТРИНГ,
 * ОБЕЩАЮЩИЙ БОЛЬШЕ, ЧЕМ УТВЕРЖДАЕТ ASSERT, — ДЕФЕКТ САМ ПО СЕБЕ.»
 *
 * Что этот файл УТВЕРЖДАЕТ (ровно это, не больше):
 *   1. для каждого входа из фикстуры вердикт пакета (дошло до HTTP / отбито
 *      локально) совпадает с вердиктом валидатора API — в ОБЕ стороны;
 *   2. если пакет отправил тело — валидатор API это тело принимает;
 *   3. единственное разрешённое расхождение — нормализация РЕГИСТРА `chain`
 *      ("Base" → "base"): здесь пакет намеренно мягче API, и это проверяется
 *      отдельным assert'ом, а не молчаливым исключением;
 *   4. `chainKeyFrom` принимает РОВНО те значения chain, что и enum валидатора,
 *      и каждое из них резолвится в сеть, которую пакет умеет оплачивать.
 * Чего НЕ утверждает: ничего про ответы API, про оплату, про MCP-транспорт,
 * про поведение сервера после 200 (в т.ч. 422 у pretrade на не-base).
 *
 * Источник контракта — снимок ЖИВОГО прод-402 (P7 сделал публикуемую схему
 * дериватом валидатора, поэтому снимок == валидатор). Пересъёмка:
 *   curl -s -D - -o /dev/null -X POST https://api.getplexa.com/v1/quote \
 *     -H 'content-type: application/json' -d '{}' | grep -i '^payment-required:' \
 *     | cut -d' ' -f2 | base64 -d | jq '.extensions.bazaar.schema.properties.input.properties.body'
 */

const FIXTURE = JSON.parse(
  readFileSync(fileURLToPath(new URL("../fixtures/api-contract-2026-07-26.json", import.meta.url)), "utf8"),
) as { quote: object; pretrade: object; _captured: string };

const ajv = new Ajv({ allErrors: false, strict: false, coerceTypes: false });
const apiAcceptsQuote = ajv.compile(FIXTURE.quote);
const apiAcceptsPretrade = ajv.compile(FIXTURE.pretrade);

const T = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const W = "0x4200000000000000000000000000000000000006";
const BASE = { chain: "base" as const };

/** Run a tool with a spy caller: returns the body it SENT, or null if refused locally. */
async function packageSends(
  tool: "quote" | "pretrade",
  args: Record<string, unknown>,
  ctx: { chain: string } = BASE,
): Promise<Record<string, unknown> | null> {
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  const spy = async (path: string, body: Record<string, unknown>) => {
    calls.push({ path, body });
    return { status: 200, json: { ok: true } };
  };
  const run = tool === "quote" ? runQuoteTool : runPretradeTool;
  await (run as (a: unknown, c: unknown, x: unknown) => Promise<unknown>)(args, spy, ctx);
  return calls.length === 0 ? null : calls[0]!.body;
}

/**
 * The ONE documented divergence: the package lowercases `chain` before sending,
 * so an agent may pass "Base" where the API enum is case-sensitive. Parity is
 * therefore evaluated against the case-normalized input.
 */
function normalizeForApi(args: Record<string, unknown>): Record<string, unknown> {
  if (typeof args.chain !== "string") return args;
  return { ...args, chain: args.chain.trim().toLowerCase() };
}

const CHAIN_ENUM = (FIXTURE.quote as { properties: { chain: { enum: string[] } } }).properties.chain.enum;

// ------------------------------------------------------------------ fixtures

const QUOTE_INPUTS: [string, Record<string, unknown>][] = [
  ["оба размера (API: валидно, sizeUSD выигрывает)", { tokenIn: T, tokenOut: W, sizeIn: "1.5", sizeUSD: "5000" }],
  ["только sizeIn", { tokenIn: T, tokenOut: W, sizeIn: "1.5" }],
  ["только sizeUSD", { tokenIn: T, tokenOut: W, sizeUSD: "5000" }],
  ["ни одного размера", { tokenIn: T, tokenOut: W }],
  ...CHAIN_ENUM.map((c): [string, Record<string, unknown>] => [
    `chain "${c}" (из enum валидатора)`,
    { tokenIn: T, tokenOut: W, sizeUSD: "5000", chain: c },
  ]),
  ["chain \"Base\" (регистр — намеренная поблажка пакета)", { tokenIn: T, tokenOut: W, sizeUSD: "5000", chain: "Base" }],
  ["chain мусорный", { tokenIn: T, tokenOut: W, sizeUSD: "5000", chain: "ethereum" }],
];

const PRETRADE_INPUTS: [string, Record<string, unknown>][] = [
  ["без chain", { token: W, sizeUSD: "1000" }],
  ["с chain base", { token: W, sizeUSD: "1000", chain: "base" }],
  ["без sizeUSD", { token: W }],
];

// -------------------------------------------------------------------- tests

describe("T-паритет: вердикт пакета == вердикт валидатора API (W7, обе стороны)", () => {
  it("/v1/quote: ни одного расхождения на фикстуре", async () => {
    const disagreements: string[] = [];
    for (const [label, args] of QUOTE_INPUTS) {
      const sent = await packageSends("quote", args);
      const pkgAccepts = sent !== null;
      const apiAccepts = apiAcceptsQuote(normalizeForApi(args));
      if (pkgAccepts !== apiAccepts) {
        disagreements.push(
          `${label}: пакет=${pkgAccepts ? "пропустил" : "ОТБИЛ"} api=${apiAccepts ? "принимает" : "отбивает"} — ${JSON.stringify(args)}`,
        );
      }
    }
    expect(disagreements).toEqual([]);
  });

  it("/v1/pretrade/check: ни одного расхождения на фикстуре", async () => {
    const disagreements: string[] = [];
    for (const [label, args] of PRETRADE_INPUTS) {
      const sent = await packageSends("pretrade", args);
      const pkgAccepts = sent !== null;
      const apiAccepts = apiAcceptsPretrade(normalizeForApi(args));
      if (pkgAccepts !== apiAccepts) {
        disagreements.push(
          `${label}: пакет=${pkgAccepts ? "пропустил" : "ОТБИЛ"} api=${apiAccepts ? "принимает" : "отбивает"} — ${JSON.stringify(args)}`,
        );
      }
    }
    expect(disagreements).toEqual([]);
  });

  it("всё, что пакет ОТПРАВЛЯЕТ, валидатор API принимает (вторая сторона паритета)", async () => {
    const rejected: string[] = [];
    for (const [label, args] of QUOTE_INPUTS) {
      const sent = await packageSends("quote", args);
      if (sent && !apiAcceptsQuote(sent)) {
        rejected.push(`quote ${label}: отправлено ${JSON.stringify(sent)} → ${ajv.errorsText(apiAcceptsQuote.errors)}`);
      }
    }
    for (const [label, args] of PRETRADE_INPUTS) {
      const sent = await packageSends("pretrade", args);
      if (sent && !apiAcceptsPretrade(sent)) {
        rejected.push(`pretrade ${label}: отправлено ${JSON.stringify(sent)} → ${ajv.errorsText(apiAcceptsPretrade.errors)}`);
      }
    }
    expect(rejected).toEqual([]);
  });

  it("нормализация регистра — ЕДИНСТВЕННОЕ расхождение, и она работает", async () => {
    const sent = await packageSends("quote", { tokenIn: T, tokenOut: W, sizeUSD: "5000", chain: "BASE" });
    expect(sent).not.toBeNull();
    // API отбил бы "BASE" дословно — пакет обязан привести к нижнему регистру
    expect(apiAcceptsQuote({ tokenIn: T, tokenOut: W, sizeUSD: "5000", chain: "BASE" })).toBe(false);
    expect(apiAcceptsQuote(sent!)).toBe(true);
  });

  // Инвариант формулируется ПОВЕДЕНЧЕСКИ: не «ключи CHAINS == enum» (алиасы —
  // это входные написания одной и той же сети, а не отдельные сети), а «пакет
  // принимает ровно те значения chain, что и валидатор API».
  it("chainKeyFrom принимает ВСЕ 9 значений enum валидатора и отвергает чужое", () => {
    const rejected = CHAIN_ENUM.filter((v) => chainKeyFrom(v) === null);
    expect(rejected).toEqual([]);
    for (const junk of ["ethereum", "base-mainnet", "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp", ""]) {
      expect({ junk, key: chainKeyFrom(junk) }).toEqual({ junk, key: null });
    }
  });

  it("каждое значение enum резолвится в сеть, которую пакет умеет оплачивать", () => {
    for (const v of CHAIN_ENUM) {
      const key = chainKeyFrom(v);
      expect({ v, known: key !== null && key in CHAINS }).toEqual({ v, known: true });
    }
  });
});
