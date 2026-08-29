import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { QuoteToolArgs, PretradeToolArgs } from "./schemas.js";
import type { EndpointCaller } from "./client.js";
import { chainKeyFrom, ACCEPTED_CHAIN_SPELLINGS, type ChainKey } from "./chains.js";

/**
 * MCP tool handlers — THIN adapters over the paid HTTP endpoints. The endpoint
 * caller is injected so the handlers are unit-testable offline (no MCP transport,
 * no network, no payment).
 *
 * M6: a non-2xx endpoint response or a thrown call returns an HONEST tool error
 * (isError: true + the real status/message) — NEVER a clean-looking empty result.
 * The agent must be able to tell a failure from a pass.
 */

/** Static context: which chain this server instance is configured to operate on. */
export interface ToolContext {
  /** configured operating chain (CHAIN env); the default quote chain + the pretrade served-list gate (P72) */
  chain: ChainKey;
}

function ok(json: unknown): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(json, null, 2) }],
    structuredContent: json as Record<string, unknown>,
  };
}

function err(message: string): CallToolResult {
  // M6: loud, honest failure — caller cannot mistake this for a successful result.
  return { content: [{ type: "text", text: message }], isError: true };
}

/** Pull a human message out of an endpoint error body, if any. */
function bodyMessage(json: unknown): string {
  if (json && typeof json === "object") {
    const j = json as Record<string, unknown>;
    if (typeof j.error === "string") return j.error;
    if (typeof j.message === "string") return j.message;
  }
  return "";
}

async function callOrError(
  call: EndpointCaller,
  path: string,
  body: unknown,
  label: string,
): Promise<CallToolResult> {
  let res: { status: number; json: unknown };
  try {
    res = await call(path, body);
  } catch (e) {
    return err(`Plexa ${label} call failed: ${(e as Error).message}`);
  }
  if (res.status < 200 || res.status >= 300) {
    const detail = bodyMessage(res.json);
    const hint =
      res.status === 402
        ? " (payment required — is a funded AGENT_WALLET_KEY configured for the MCP server?)"
        : "";
    return err(`Plexa ${label} returned HTTP ${res.status}${detail ? `: ${detail}` : ""}${hint}`);
  }
  return ok(res.json);
}

export async function runQuoteTool(
  args: QuoteToolArgs,
  call: EndpointCaller,
  ctx: ToolContext,
): Promise<CallToolResult> {
  const hasIn = args.sizeIn !== undefined && args.sizeIn !== "";
  const hasUsd = args.sizeUSD !== undefined && args.sizeUSD !== "";
  // P9: mirror the endpoint contract, do not invent a stricter one. /v1/quote
  // requires AT LEAST ONE size and, since P4, accepts both (sizeUSD wins). The
  // old "exactly one" refusal blocked the call CLIENT-SIDE — the request never
  // reached us, so it left no trace and could not even be diagnosed from logs.
  if (!hasIn && !hasUsd) {
    return err("plexa_quote: provide at least one of sizeIn or sizeUSD (if both, sizeUSD wins).");
  }
  // chain: per-call override (validated) → else the server's configured chain.
  let chain: ChainKey = ctx.chain;
  if (args.chain !== undefined && args.chain !== "") {
    const k = chainKeyFrom(args.chain);
    if (!k) {
      return err(
        `plexa_quote: unknown chain "${args.chain}" (accepted: ${ACCEPTED_CHAIN_SPELLINGS.join(" | ")}).`,
      );
    }
    chain = k;
  }
  const body = {
    tokenIn: args.tokenIn,
    tokenOut: args.tokenOut,
    // both are forwarded verbatim when both are given — the endpoint applies the
    // documented precedence (sizeUSD wins, sizeIn ignored) and says so in `note`.
    ...(hasIn ? { sizeIn: args.sizeIn } : {}),
    ...(hasUsd ? { sizeUSD: args.sizeUSD } : {}),
    // omit `chain` on base to keep requests byte-identical to legacy base-only clients
    ...(chain !== "base" ? { chain } : {}),
  };
  return callOrError(call, "/v1/quote", body, "quote");
}

export async function runPretradeTool(
  args: PretradeToolArgs,
  call: EndpointCaller,
  ctx: ToolContext,
): Promise<CallToolResult> {
  /**
   * P72 — СЕТИ, НА КОТОРЫХ ЗАЩИТНАЯ ПОЛОВИНА ОБСЛУЖИВАЕТСЯ.
   *
   * Здесь стоял жёсткий отказ на всё, кроме base. С P72 котёл выхода измерен и
   * подтверждён живым пробоем на Polygon и Arbitrum, и этот отказ стал бы
   * ЛОЖНЫМ — адаптер запрещал бы вызов, который эндпоинт обслуживает.
   *
   * Пакет — отдельное дерево и `src/` продукта импортировать не может, поэтому
   * список держится МОСТОМ: тест `p72_multichain_pot` в репозитории Plexa
   * сверяет его с `pretradeReady` реестра и краснеет на расхождении.
   */
  const PRETRADE_SERVED: readonly ChainKey[] = ["base", "polygon", "arbitrum"];
  if (!PRETRADE_SERVED.includes(ctx.chain)) {
    return err(
      `plexa_pretrade_check is served on ${PRETRADE_SERVED.join(", ")}, but this server is configured for ` +
        `CHAIN=${ctx.chain}. Set CHAIN to one of them, or use plexa_quote on ${ctx.chain}.`,
    );
  }
  // P9: `chain` is now advertised in the tool shape, so it must actually be
  // forwarded — a documented field the adapter silently drops is the same class
  // of lie this slice exists to remove. Unknown spellings are refused here for
  // the same reason as in quote: the endpoint's enum would refuse them too.
  // P72: сеть по умолчанию — та, на которую настроен сервер, а не всегда base.
  let chain: ChainKey = ctx.chain;
  if (args.chain !== undefined && args.chain !== "") {
    const k = chainKeyFrom(args.chain);
    if (!k) {
      return err(
        `plexa_pretrade_check: unknown chain "${args.chain}" (accepted: ${ACCEPTED_CHAIN_SPELLINGS.join(" | ")}).`,
      );
    }
    if (!PRETRADE_SERVED.includes(k)) {
      return err(
        `plexa_pretrade_check is served on ${PRETRADE_SERVED.join(", ")} — "${args.chain}" has no ` +
          "on-chain-verified exit-liquidity coverage, and the endpoint would answer 422.",
      );
    }
    chain = k;
  }
  const body = {
    token: args.token,
    ...(args.sizeUSD !== undefined && args.sizeUSD !== "" ? { sizeUSD: args.sizeUSD } : {}),
    chain,
  };
  return callOrError(call, "/v1/pretrade/check", body, "pretrade/check");
}
