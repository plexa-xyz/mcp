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
}

export const CHAINS: Record<ChainKey, ChainInfo> = {
  base: { key: "base", chainId: 8453, caip2: "eip155:8453" },
  polygon: { key: "polygon", chainId: 137, caip2: "eip155:137" },
  arbitrum: { key: "arbitrum", chainId: 42161, caip2: "eip155:42161" },
};

const CAIP2_TO_KEY: Record<string, ChainKey> = {
  "eip155:8453": "base",
  "eip155:137": "polygon",
  "eip155:42161": "arbitrum",
};

/** Resolve an alias ("base"/"polygon"/"arbitrum") or CAIP-2 to a ChainKey, or null. */
export function chainKeyFrom(raw: string | undefined): ChainKey | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (s in CHAINS) return s as ChainKey;
  if (s in CAIP2_TO_KEY) return CAIP2_TO_KEY[s]!;
  return null;
}

/** Resolve the operating chain from the CHAIN env (default base). Throws on unknown. */
export function resolveChain(raw: string | undefined): ChainInfo {
  if (!raw || raw.trim() === "") return CHAINS.base;
  const key = chainKeyFrom(raw);
  if (!key) {
    throw new Error(
      `CHAIN "${raw}" not supported. Use one of: base | polygon | arbitrum (or CAIP-2 eip155:8453/137/42161).`,
    );
  }
  return CHAINS[key];
}
