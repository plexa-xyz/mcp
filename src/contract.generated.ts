/**
 * СГЕНЕРИРОВАНО — НЕ ПРАВИТЬ РУКАМИ.
 *
 * Источник: репозиторий Plexa, `scripts/p100_mcp_contract_build.ts`.
 * Пересборка:  npx tsx scripts/p100_mcp_contract_build.ts
 * Проверка:    npx tsx scripts/p100_mcp_contract_build.ts --check
 *
 * Здесь лежат ТОЛЬКО те строки и числа, которые обязаны совпадать с ответом API
 * побуквенно: цены, пути, пороги, словарь вердикта, закрытые списки и публикуемые
 * оговорки. Собственная проза пакета остаётся в `schemas.ts` — она описывает продукт,
 * а не контракт, и генератору не принадлежит.
 */

/** цены платных маршрутов — из `DEFAULT_PRICES` сервера */
export const PLEXA_PRICES = { quote: "$0.02", pretrade: "$0.05" } as const;

/**
 * канонические пути. АЛИАСОВ ЗДЕСЬ НЕТ НАМЕРЕННО: у MCP-клиента нет поиска по URL, он видит
 * два инструмента и зовёт канонический путь; алиасы нужны каталогам, а в пакете они показали
 * бы четыре продукта вместо двух (решение зафиксировано в `test/unit/channels_aliases.test.ts`).
 */
export const PLEXA_PATHS = { quote: "/v1/quote", pretrade: "/v1/pretrade/check" } as const;

/** пороги вердикта в ДОЛЯХ (проценты для текста считаются из них, как на сервере) */
export const PLEXA_THRESHOLDS = {
  exitLiquidityFloorFraction: 0.05,
  exitReachClearFraction: 0.9,
} as const;

/** словарь вердикта и закрытые списки */
export const PLEXA_VERDICT_VALUES = ["avoid", "clear", "unknown"] as const;
export const PLEXA_VERDICT_TRIGGERS = ["NO_EXIT_VENUE", "EXIT_LIQUIDITY_DRAINED", "TRADING_DISABLED"] as const;
export const PLEXA_MEASUREMENT_STATUSES = ["measured", "not_measured", "no_route", "refused", "unsellable", "vendor_silent"] as const;

/** поля `liquidityCoverage` — тот же список, которым сторож P35 проверяет каналы */
export const PLEXA_LIQUIDITY_COVERAGE_FIELDS = ["conclusive", "poolsFound", "factoriesChecked", "unmeasuredVenues", "unmeasuredVenueNames", "venuesUnread", "singletonPoolsSeen", "singletonPoolsCounted", "singletonPoolsRejected", "singletonPoolsHooked", "singletonPoolsHookRefused", "singletonHookFlags", "singletonScanTruncated", "secondHopAssetsSeen", "secondHopAssetsCounted", "secondHopAssetsRejected", "secondHopTruncated", "secondHopUsd", "secondHopAssets", "exitPotBound", "exitPotBoundReason", "exitVenuesCounted", "singletonPoolsDiscovered", "singletonPoolsUnasked", "exitLadderTopUsd", "exitLadderBrokeAtUsd", "exitLadderPoolsProbed", "exitLadderStatus", "exitLadderScope", "secondHopStatus", "exitPotUnquotedUsd", "exitVenuesUnquoted", "exitPotBasis", "exitReachUsd", "exitReachStatus", "exitReachRoad", "exitPoolInventoryUsd", "asOfBlockFirst", "asOfBlock"] as const;

/** семантика вердикта и `confidence` — дословно как в openapi/402 */
export const PLEXA_VERDICT_SEMANTICS = "\"avoid\" = a listed trap was PROVEN at this block (see `triggers`); \"clear\" = none of them fired AND the liquidity sweep reached a conclusion; \"unknown\" = none fired but the sweep did NOT reach a conclusion (`liquidityCoverage.conclusive: false`), so absence of a trap is not established — see the `exit-coverage-incomplete:<what>` line in `reasons`. \"clear\" is NOT a safety rating and NOT a prediction — structural risk lives in `risk_profile`.";
export const PLEXA_CONFIDENCE_SEMANTICS = "On \"avoid\" this is confidence IN THE TRIGGER, which is a measurement taken this call, so it is always \"high\" — a check that failed elsewhere does not make the measured trap less true. On \"clear\" it is how COMPLETE the checks were: fewer axes computed, lower confidence. On \"unknown\" it is capped at \"low\" by construction: the check the verdict depends on did not finish, so a high number there would contradict the verdict word next to it. Either way the gaps are reported explicitly — see `reasons` and the null fields in `risk_profile`.";

/** P99 — условие замера цены (лимит газа настоящей сделки) */
export const PLEXA_QUOTE_GAS_NOTE = "Gas conditions: prices here are measured with a REAL trade's gas limit (12,000,000 units), not with the node's default (the block gas limit) — some Uniswap v4 hooks set their fee from the gas available to the caller (we measured one charging 0% above ~18.7M gas and 9% below), so a quote taken with the node default can promise what no trade can get; a venue whose quote does not fit that limit is dropped from the answer instead of being quoted under conditions a trade cannot reproduce. ";

/** P100 — области и дороги выхода (`exitLadderScope` / `exitReachRoad`) */
export const PLEXA_EXIT_ROADS_NOTE = "Roads are named, not implied: exitLadderStatus describes ONLY the roads in exitLadderScope (\"uniswap-v4-direct\" — direct Uniswap v4 pools), while the road the pot was actually measured on is named in exitReachRoad (\"direct\" or \"via <asset>\"). They are often different, and \"unsellable\" beside a non-empty pot means exactly that, not \"this token cannot be sold\". For the same reason exitPoolInventoryUsd stops being an upper bound whenever the v4 ladder ran (its v4 share is then the ladder's reach, not inventory) and it never includes the second leg of a two-leg sale. ";
