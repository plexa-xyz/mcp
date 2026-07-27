import { z } from "zod";
import { ACCEPTED_CHAIN_SPELLINGS } from "./chains.js";

/**
 * MCP tool input schemas + LLM-facing descriptions. These descriptions are what
 * an agent reads to decide whether/when to call Plexa — written for machine
 * consumption: purpose, when to call, inputs, cost, disclaimer.
 *
 * The tools are THIN WRAPPERS over the public paid HTTP endpoints
 * (POST /v1/quote $0.02, POST /v1/pretrade/check $0.05). There is NO engine,
 * verdict, or pricing logic in this package — that lives behind api.getplexa.com.
 */

const ADDRESS_DESC =
  "ERC-20 contract address (0x + 40 hex) on the chain this server is configured for. Not a symbol.";

/** plexa_quote — wraps POST /v1/quote */
export const quoteInputShape = {
  tokenIn: z.string().describe(`Token being sold. ${ADDRESS_DESC}`),
  tokenOut: z.string().describe(`Token being bought. ${ADDRESS_DESC}`),
  sizeIn: z
    .string()
    .optional()
    .describe(
      'Trade size as a human amount of tokenIn, e.g. "1.5" for 1.5 WETH. A STRING, not a number. ' +
        "Provide at least one of sizeIn or sizeUSD; if you send both, sizeUSD wins and sizeIn is ignored.",
    ),
  sizeUSD: z
    .string()
    .optional()
    .describe(
      'Trade size as a USD notional, e.g. "5000". A STRING, not a number; positive, no thousands ' +
        'separator ("5,000" is rejected) and no exponent. Provide at least one of sizeIn or sizeUSD; ' +
        "if you send both, sizeUSD wins.",
    ),
  chain: z
    .string()
    .optional()
    .describe(
      `Optional chain override for THIS quote. Accepted: ${ACCEPTED_CHAIN_SPELLINGS.join(" | ")} ` +
        "(case is normalized for you). Omit to use the server's configured chain (CHAIN env, " +
        "default base). Payment is always made on the configured chain regardless of this override.",
    ),
} as const;

export const QUOTE_TOOL_DESCRIPTION =
  "Get EXECUTABLE on-chain liquidity for a swap (Base / Polygon / Arbitrum) before trading: the real " +
  "fill price under a given size (not the mid/spot quote), price impact in bps, " +
  "realizable depth, the route (per-leg dex/pool/fee), worst-case slippage, and a confidence rating. " +
  "Sources Uniswap v3 + Aerodrome/Algebra via canonical on-chain quoters. " +
  "Call this when an agent needs to know what price a swap of a specific size will " +
  "ACTUALLY execute at, especially for thin/long-tail tokens. " +
  "Cost: $0.02 USDC per call via x402 (paid automatically by the configured wallet). " +
  "Returns informational market data, NOT financial advice.";

/** plexa_pretrade_check — wraps POST /v1/pretrade/check (Base-only today) */
export const pretradeInputShape = {
  token: z.string().describe(`Token to vet before buying. ${ADDRESS_DESC}`),
  sizeUSD: z
    .string()
    .optional()
    .describe(
      'Optional USD notional for the executable-quote sub-result, e.g. "1000" (default 1000). ' +
        'A STRING, not a number; positive, no thousands separator ("1,000" is rejected).',
    ),
  chain: z
    .string()
    .optional()
    .describe(
      `Optional. The endpoint accepts ${ACCEPTED_CHAIN_SPELLINGS.join(" | ")}, but the safety flags ` +
        "are Base-tuned, so anything other than base currently answers 422 rather than returning " +
        "Base-calibrated flags for another chain. Omit unless you know why you need it.",
    ),
} as const;

export const PRETRADE_TOOL_DESCRIPTION =
  "Economic-safety verdict for a token on Base before buying it: ok / caution / avoid " +
  "with human-readable reasons and a confidence rating. Combines liquidity structure, " +
  "holder concentration (ANY token age: top-1/top-10 share of supply computed from holder " +
  "balances and on-chain totalSupply; the data age travels in the response, and a vendor " +
  "outage answers \"unknown\" with an explicit reason, never a clean default), token age, " +
  "fee-on-transfer/honeypot fingerprints, and oracle/" +
  "price sanity, plus an executable quote. " +
  "Call this to screen a token for rug / honeypot / trap risk before an agent trades it. " +
  "Base-only today (configure the server with CHAIN=base to use it). " +
  "Cost: $0.05 USDC per call via x402 (paid automatically by the configured wallet). " +
  "Heuristic economic signal, NOT financial advice; absence of flags is not a guarantee " +
  "of safety.";

export interface QuoteToolArgs {
  tokenIn: string;
  tokenOut: string;
  sizeIn?: string;
  sizeUSD?: string;
  chain?: string;
}
export interface PretradeToolArgs {
  token: string;
  sizeUSD?: string;
  chain?: string;
}
