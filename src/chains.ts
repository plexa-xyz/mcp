/**
 * Chain registry for the Plexa MCP server — THIN. The package is a client of the
 * public Plexa API: it does NOT quote or price anything itself. All it needs to
 * know per chain is (a) the CAIP-2 id to PAY on (so the x402 402-challenge picks
 * the network the agent's wallet is funded on) and (b) the alias the Plexa API
 * expects in the request body. The liquidity engine lives behind api.getplexa.com.
 */

export type ChainKey = "base" | "polygon" | "arbitrum";

export interface ChainInfo {
  key: ChainKey;
  /** numeric EVM chain id */
  chainId: number;
  /** CAIP-2 network id used for x402 payment selection + request `chain` field */
  caip2: `eip155:${number}`;
  /**
   * P110: native USDC on this chain — the ONLY token the payer signs for.
   * Source: Circle, https://developers.circle.com/stablecoins/usdc-contract-addresses
   * (read 2026-12-19); checked at startup against @x402/evm DEFAULT_STABLECOINS.
   */
  usdc: `0x${string}`;
}

export const CHAINS: Record<ChainKey, ChainInfo> = {
  base: { key: "base", chainId: 8453, caip2: "eip155:8453", usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" },
  polygon: { key: "polygon", chainId: 137, caip2: "eip155:137", usdc: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359" },
  arbitrum: { key: "arbitrum", chainId: 42161, caip2: "eip155:42161", usdc: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831" },
};

const CAIP2_TO_KEY: Record<string, ChainKey> = {
  "eip155:8453": "base",
  "eip155:137": "polygon",
  "eip155:42161": "arbitrum",
};

/**
 * Extra spellings the Plexa API accepts for the SAME chain (P9).
 *
 * Not new networks — input aliases from the API's `chain` enum
 * (~/plexa src/engine/chains.ts, ACCEPTED_CHAIN_VALUES). The package used to
 * reject them locally, so an agent that wrote "matic" never reached the endpoint
 * that would have answered it. Kept separate so CHAINS stays one entry per real
 * network; parity with the enum is asserted in test/unit/contract_parity.test.ts.
 */
const ALIAS_TO_KEY: Record<string, ChainKey> = {
  matic: "polygon",
  "arbitrum-one": "arbitrum",
  arb: "arbitrum",
};

/** Every spelling the API accepts, for error messages that match reality. */
export const ACCEPTED_CHAIN_SPELLINGS: readonly string[] = [
  ...Object.keys(CHAINS),
  ...Object.keys(ALIAS_TO_KEY),
  ...Object.keys(CAIP2_TO_KEY),
];

/**
 * Resolve any spelling the API accepts (alias or CAIP-2) to a ChainKey, or null.
 * Case-insensitive ON PURPOSE: the API enum IS case-sensitive, so normalizing
 * here is the one place the package is deliberately more forgiving than the API
 * ("Base" → "base" reaches the endpoint instead of being 400-ed).
 */
export function chainKeyFrom(raw: string | undefined): ChainKey | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (s in CHAINS) return s as ChainKey;
  if (s in CAIP2_TO_KEY) return CAIP2_TO_KEY[s]!;
  if (s in ALIAS_TO_KEY) return ALIAS_TO_KEY[s]!;
  return null;
}

/** Resolve the operating chain from the CHAIN env (default base). Throws on unknown. */
export function resolveChain(raw: string | undefined): ChainInfo {
  if (!raw || raw.trim() === "") return CHAINS.base;
  const key = chainKeyFrom(raw);
  if (!key) {
    throw new Error(`CHAIN "${raw}" not supported. Use one of: ${ACCEPTED_CHAIN_SPELLINGS.join(" | ")}.`);
  }
  return CHAINS[key];
}
