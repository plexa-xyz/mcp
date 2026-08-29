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
  "Sources Uniswap v3, Aerodrome, Aerodrome Slipstream (concentrated liquidity) and Uniswap v4 " +
  "via canonical on-chain quoters — v4 is SIMULATED per pool through the canonical V4Quoter so hooks " +
  "execute; a pool whose hook rejects the simulation is left out of the route rather than guessed at. " +
  "On Polygon and Arbitrum the quoters are Uniswap v3 and Algebra (QuickSwap, Camelot). " +
  "Call this when an agent needs to know what price a swap of a specific size will " +
  "ACTUALLY execute at, especially for thin/long-tail tokens. " +
  // P16: `spotPrice` перестал быть числом всегда — и это надо было сказать раньше
  "`spotPrice` is NULLABLE: when no reference mid is defensible at this size, `spotPrice` and " +
  "`priceImpactBps` come back null rather than confidently wrong — an impact measured against a " +
  "moving origin is worse than no impact at all. " +
  // P25
  "Every response carries `validUntil` (epoch ms): asking again before it returns the same answer. " +
  "It is a statement about when WE recompute, not a promise that the market held still. " +
  "Cost: $0.02 USDC per call via x402 (paid automatically by the configured wallet). " +
  "FIRST CALL FROM A NEW WALLET IS FREE: the full response, every field, same engine as a paid call — only the COUNT is limited (one per wallet, shared across both endpoints). Sign the x402 payment as usual; nothing is settled on-chain for that first call. You do not have to take that on trust: every 200 response carries `freeTrialApplied` — true when THAT call was served free, false when it was billed. " +
  // P66 — рыночная сверка: агент видит и наше число, и чужое, и разницу.
  "MARKET CROSS-CHECK: every quote also carries `marketRoute` {source, amountOut, impactBps, " +
  "splitTop[{venue, share}]} — what an aggregator offers for the SAME input in the same minute — plus " +
  "`divergenceBps` (how far OUR output is from it; negative means we give less) and `singleRouteOnly`. " +
  "`singleRouteOnly: true` means the gap exceeded the threshold: the market filled by SPLITTING the order " +
  "or on a venue outside our coverage, while we answer with the best SINGLE route. We do NOT substitute " +
  "their number for ours — you get both and the difference, and the decision stays yours. If the aggregator " +
  "is silent, `marketRoute` is null and `marketRouteUnavailable` names the reason; the quote itself is unaffected. " +
  /**
   * P74 — СЛОВАРЬ КОДОВ ФЛАГОВ. До этого слайса коды `flags[].code` не были
   * описаны нигде: агент, читающий только документацию, узнавал их опытным путём.
   * Пакет — отдельное дерево и `src/` продукта импортировать не может, поэтому
   * список держится МОСТОМ: тест `p74_venue_outliers` в репозитории Plexa
   * сверяет его с `QUOTE_FLAG_SEMANTICS` и краснеет на расхождении.
   */
  "FLAG VOCABULARY (`flags[].code`, closed list): NO_ROUTE — nothing we cover could fill this pair at this size. " +
  "SINGLE_POOL — one venue priced it, so no independent cross-check exists in this answer. " +
  "THIN_LIQUIDITY — the book is thin relative to your size. " +
  "SOURCE_DIVERGENCE — the venues disagree with each other; on a pair holding both a deep pool and dust pools that is normal dispersion, NOT proof of error. " +
  "HIGH_IMPACT — impact above 500 bps at THIS size; the size is the cause, not the token. " +
  "MULTI_HOP_ONLY — no direct pool, so two fees and two impacts apply. " +
  "SPOT_REFERENCE_DEGRADED — no defensible mid, so spotPrice/priceImpactBps/worstCaseSlippageBps are null. " +
  "DEGENERATE_POOL_EXCLUDED — a pool offering more output than the whole supply of the output token was dropped from the route set. " +
  "MARKET_DIVERGENCE — our output differs from the aggregator by more than the threshold. " +
  "`severity` is info|warn|critical and says how much the flag should weigh, not how bad the token is. " +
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
      `Optional. The endpoint accepts ${ACCEPTED_CHAIN_SPELLINGS.join(" | ")}; the safety verdict ` +
        "is served on base, polygon and arbitrum — every network whose exit-liquidity coverage has been " +
        "confirmed on-chain. A network outside that list answers 422 rather than a verdict built on an " +
        "unmeasured pot. Coverage differs per network: the exit pot spans 13 liquidity factories on base, " +
        "15 on polygon and 10 on arbitrum, plus Uniswap v4 on all three; but on polygon and arbitrum v4 " +
        "counts toward the pot and NOT toward the price, so there the quote sub-result can be worse than " +
        "the market while the verdict still sees that liquidity. Omit unless you know why you need it.",
    ),
} as const;

export const PRETRADE_TOOL_DESCRIPTION =
  "Two-level economic-safety check for an ERC-20 on Base, Polygon or Arbitrum before buying it. " +
  "LEVEL 1 — verdict: \"avoid\" ONLY when a listed trap is PROVEN on-chain at that block " +
  "(NO_EXIT_VENUE: no pool exists to sell back into; EXIT_LIQUIDITY_DRAINED: the counter-asset " +
  "pot is smaller than 5% of the size you asked about — the pot is an upper bound on what a " +
  "sale can return, so under 5% you recover at most 5 cents on the dollar; TRADING_DISABLED: the token's own " +
  "trading gate reads false). \"clear\" means none of them fired — it is NOT a safety rating " +
  "and NOT a prediction, so do not treat it as \"safe\". " +
  "LEVEL 2 — risk_profile: token age, holder concentration (ANY token age: top-1/top-10 share " +
  "of supply computed from holder balances and on-chain totalSupply; the data age travels in " +
  "the response, and a vendor outage answers \"unknown\" with an explicit reason, never a clean " +
  "default), liquidity structure including exitLiquidityUsd (the dollars a sell can actually " +
  "reach, across up to TWO hops: pairs against WETH/USDC directly, plus pairs against any other " +
  "counter asset whose own exit we confirmed — see EXIT MEASURABILITY below), oracle availability, and fee-on-transfer / blacklist / limit fingerprints — reported " +
  "as measured DATA with plain-language notes, not as severities. Weigh them yourself: on 40 " +
  "outcome-labelled Base tokens those structural factors marked live and dead tokens at the " +
  "same rate, which is why they no longer produce a verdict. " +
  "CONFIDENCE means different things on the two branches: on \"avoid\" it is confidence in the " +
  "TRIGGER, which is a measurement taken that call, so it is always \"high\" — do NOT gate on it " +
  "(`if confidence < high: ignore` would skip a proven trap); on \"clear\" it is how complete the " +
  "checks were, and there it is worth reading. Gaps are always reported explicitly in `reasons` " +
  "and as nulls in `risk_profile`. " +
  // P25 — свежесть и полнота одним сравнением каждая
  "FRESHNESS AND COMPLETENESS: `validUntil` (epoch ms) is until when asking again returns THIS " +
  "answer — a statement about our recomputation, not about the market. `coverage` " +
  "{axesExpected, axesReporting} is how many of the 5 axes produced a result. " +
  // P28/P30/P31 — блок про измеримость выхода
  "EXIT MEASURABILITY: `liquidityCoverage` is a top-level block that says whether the exit check " +
  "reached a CONCLUSION, so you do not have to infer it from the numbers. `conclusive: true` with " +
  "`poolsFound: 0` means every covered factory was queried and no pool exists — that is a " +
  "measurement, and it is what raises NO_EXIT_VENUE; `conclusive: false` means an AMM we cannot " +
  "measure holds this token, so exit triggers are not raised on this call; `poolsFound: null` with " +
  "`factoriesChecked: 0` means discovery did not run at all. `factoriesChecked` is 13 liquidity " +
  "factories (Uniswap v3, Aerodrome AMM + 3 Slipstream, Pancake v3, Sushi v3, 6 v2-family) " +
  "covering 77.5% of 30-day Base DEX volume; `venuesUnread` counts venues that simply did not " +
  "answer this call (retrying may complete the answer), `unmeasuredVenues` / `unmeasuredVenueNames` " +
  "cover both those and AMMs we cannot measure by design. " +
  "SINGLETON AMMs (Uniswap v4) are simulated per pool through the canonical V4Quoter, so hooks " +
  "execute, and the three outcomes are separate counts: `singletonPoolsCounted` (simulation " +
  "succeeded, proceeds are inside exitLiquidityUsd), `singletonPoolsRejected` (the chain refused " +
  "the sale — a measurement about that pool, not a gap in our data), and pools left unqueried " +
  "because the scan hit its work cap, flagged by `singletonScanTruncated`. `singletonPoolsSeen` is " +
  "the total found and `singletonPoolsHooked` how many run a hook inside the swap. " +
  // P68 — второй прыжок: выход, который не проходит через WETH/USDC
  "ROADS OUT THAT ARE NOT WETH/USDC: a token can be perfectly sellable against some third asset " +
  "(measured on Base: HALO trades against VIRTUAL, three tokens of one family against ADS, SOGNI " +
  "against USDT), and until 2026-08-27 the pot did not look there and we called that \"no exit\". " +
  "`secondHopAssetsSeen` is how many such counter assets the factories list a pool for with this " +
  "token — enumerated from the factories' own pool-creation events, so no list of \"good\" assets " +
  "is involved; `secondHopAssetsCounted` how many of those roads we CONFIRMED by quoting that " +
  "asset's own exit to USDC with our own engine; `secondHopAssetsRejected` how many we could not " +
  "confirm (they add nothing to the pot AND make the exit inconclusive, never a silent zero); " +
  "`secondHopTruncated` says more roads existed than the per-call cap; `secondHopUsd` how many " +
  "dollars of exitLiquidityUsd came from them, and `secondHopAssets` names them as `SYMBOL:usd`. " +
  "The pot takes the BOTTLENECK of the two hops — the counter asset sitting in the token's pair " +
  "valued at its own mid, against what that asset's market actually pays for it — never their sum. " +
  "This search only runs when the WETH/USDC pot is below the drain floor: above it another road " +
  "cannot change the answer. " +
  "`asOfBlockFirst` and `asOfBlock` are the Base blocks at the start and end of the liquidity " +
  "reads: equal means the axis was read inside one block and is reproducible there, different " +
  "means no single block describes it and the gap is the size of that uncertainty. " +
  // P33/P34 — возраст данных концентрации
  "HOLDER DATA AGE: `risk_profile.concentration` carries `ageSec` and `stale`. `ageSec: null` with " +
  "`stale: false` means read on this call; a number means measured that many seconds ago; " +
  "`stale: true` means the holder source was unreachable and the LAST KNOWN measurement is " +
  "reported instead of nothing (confidence drops); `stale: null` means there is no holder value " +
  "at all, so there is nothing for the freshness flag to describe. `holdersExact: false` means the " +
  "TOTAL number of holders is unknown (a tariff limit on our side) — the top-10 shares themselves " +
  "are complete. " +
  "Plus an executable quote sub-result (`spotPrice` is nullable there — see plexa_quote). " +
  // P60 — шесть блоков контекста (P50/P52). До этой правки описание обрывалось на
  // liquidityCoverage: агент не знал, что в ответе есть identity/valuation/
  // ownership/dormancy/market и, главное, карта источников.
  // P61 — конверт ответа именами полей: агент должен знать состав ДО вызова.
  "RESPONSE ENVELOPE: `chain`, `token`, `verdict`, `triggers`, `confidence`, `reasons`, " +
  "`risk_profile`, `flags` (the five raw signals behind the axes), `quote`, `sizeUSD`, " +
  "`disclaimer`, `ts` (when we computed it, epoch ms), `validUntil`, `coverage`, " +
  "`liquidityCoverage`, plus the six context blocks below. " +
  "CONTEXT BLOCKS beyond the verdict: `identity` (name, symbol, decimals, totalSupply read " +
  "straight from the token contract at this block, not from a listing database); " +
  "`valuation.fdvExecutableUsd` (fully-diluted value at the price YOUR size executes at — " +
  "deliberately a DIFFERENT quantity from a market-data site's market cap, because the " +
  "executable price is worse than spot on a thin book and totalSupply is THIS chain's supply; " +
  "the vendor's global figure rides along as `market.marketCapUsd`, so compare them, do not " +
  "equate them); `ownership` (`ownerRenounced`, `isMintable`, creator address and the creator's " +
  "remaining share — `ownerRenounced: null` means no owner() answered, which is UNKNOWN and NOT " +
  "renounced); `dormancy` (how long the top holder has sat still; null with a stated reason when " +
  "the holder axis produced no block); `market` (third-party spot price, 24h volume, market cap " +
  "and holder count, republished as-is — we did not measure any of it). " +
  "SOURCE MAP: `sources` attributes EVERY field of the response — `measured` (ours, off-chain " +
  "state read this call), `derived:<formula>` (ours, computed from other fields of this same " +
  "response), `vendor:<name>` (somebody else's number, republished and signed as theirs), and " +
  "`unavailable:<reason>` (no value, with the reason named). Read `sources` before trusting a " +
  "number: it is what keeps \"we could not check\" distinguishable from \"we checked and it is " +
  "fine\", and it is the field that tells you which parts of the answer are ours. " +
  "v2 since 2026-08-01: the old ok / caution / avoid scale is gone. " +
  "Base-only today (configure the server with CHAIN=base to use it). " +
  "Cost: $0.05 USDC per call via x402 (paid automatically by the configured wallet). " +
  "FIRST CALL FROM A NEW WALLET IS FREE: the full response, every field, same engine as a paid call — only the COUNT is limited (one per wallet, shared across both endpoints). Sign the x402 payment as usual; nothing is settled on-chain for that first call. You do not have to take that on trust: every 200 response carries `freeTrialApplied` — true when THAT call was served free, false when it was billed. " +
  "Support: support@getplexa.com · https://t.me/getplexa_bot · https://github.com/plexa-xyz · " +
  "https://getplexa.com. " +
  "Heuristic economic signal, NOT financial advice; absence of a proven trap is not a " +
  "guarantee of safety.";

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
