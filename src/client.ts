import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { x402Client, x402HTTPClient } from "@x402/core/client";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { wrapFetchWithPayment } from "@x402/fetch";
import { CHAINS, chainKeyFrom } from "./chains.js";
import { PLEXA_PATHS, PLEXA_PRICES } from "./contract.generated.js";
import {
  PaymentRefused,
  assertPayable,
  assertUsdcMatchesX402Defaults,
  guardPolicy,
  isPaymentRequiredBody,
  usdPriceToAtomic,
  type PayerGuard,
} from "./payer-guard.js";

/**
 * The x402-paying HTTP caller for the Plexa public API.
 *
 * x402-in-MCP mechanism [Coinbase x402 docs https://docs.cdp.coinbase.com/x402/mcp-server]:
 * MCP has NO native payment. This server acts as an x402 CLIENT — it wraps `fetch`
 * so that a `402 Payment Required` is paid automatically: it reads the payment
 * requirements, signs a USDC EIP-3009 authorization with the configured wallet,
 * and retries. Plexa NEVER sees the key — signing is local.
 *
 * The wallet key comes from an env var the developer sets in their MCP client
 * config (AGENT_WALLET_KEY). It is read once into a viem account and never logged,
 * stored, or transmitted anywhere but the local signature.
 *
 * P110 — the payer signs only what it agreed to (see payer-guard.ts): USDC of the
 * configured CHAIN, at most the route's known price (PLEXA_PRICES, generated from
 * the server). The first offer passing that check is paid; none passing → refused
 * before signing. A redirect is never followed (the signed request is never re-sent
 * elsewhere), and a 2xx carrying a payment-required challenge is an error.
 */

/** Calls a Plexa HTTP endpoint (paying any 402 inline). */
export type EndpointCaller = (
  path: string,
  body: unknown,
) => Promise<{ status: number; json: unknown }>;

function log(msg: string): void {
  // stdout is the MCP JSON-RPC channel — diagnostics MUST go to stderr only.
  process.stderr.write(`[plexa-mcp] ${msg}\n`);
}

/** Known price of each paid route, atomic USDC — the ceiling of one signature. */
const ROUTE_PRICE_ATOMIC: Readonly<Record<string, bigint>> = {
  [PLEXA_PATHS.quote]: usdPriceToAtomic(PLEXA_PRICES.quote),
  [PLEXA_PATHS.pretrade]: usdPriceToAtomic(PLEXA_PRICES.pretrade),
};

/**
 * One paying fetch per call, so the price ceiling belongs to that call alone (MCP
 * calls run concurrently; no shared "current route"). Only x402 v2 on the configured
 * network is registered — v1 is not, unlike `registerExactEvmScheme`.
 */
function payingFetch(account: PrivateKeyAccount, guard: PayerGuard): typeof fetch {
  const client = new x402Client(); // default selector: first offer left by the policy
  client.register(guard.network, new ExactEvmScheme(account));
  client.registerPolicy(guardPolicy(guard));
  const http = new x402HTTPClient(client).onPaymentRequired(async ({ paymentRequired }) => {
    assertPayable(paymentRequired, guard); // throws PaymentRefused as is — before any signature
  });
  return wrapFetchWithPayment(globalThis.fetch, http);
}

export function buildEndpointCaller(opts: {
  baseUrl: string;
  walletKey?: string;
  /** CAIP-2 of the chain to PAY on (the chain the wallet is funded on). Required with a wallet. */
  payNetworkCaip2?: `eip155:${number}`;
}): EndpointCaller {
  let fetchFor: (path: string) => typeof fetch = () => globalThis.fetch;

  if (opts.walletKey) {
    const key = opts.payNetworkCaip2 ? chainKeyFrom(opts.payNetworkCaip2) : null;
    if (!key) {
      throw new Error(`cannot pay without a supported CHAIN (got ${String(opts.payNetworkCaip2)})`);
    }
    const chain = CHAINS[key];
    assertUsdcMatchesX402Defaults(chain.caip2, chain.usdc);
    const account = privateKeyToAccount(opts.walletKey as `0x${string}`);
    fetchFor = (path) => {
      const maxAtomic = ROUTE_PRICE_ATOMIC[path];
      if (maxAtomic === undefined) throw new PaymentRefused(`no known price for ${path} — refusing to pay for it`);
      return payingFetch(account, { network: chain.caip2, usdc: chain.usdc, maxAtomic, route: path });
    };
    log(`x402 payer configured: ${account.address} (pays USDC on ${chain.caip2}, at most the route price)`);
  } else {
    log("no AGENT_WALLET_KEY set — paid calls will return HTTP 402 (configure a funded wallet to use the tools)");
  }

  return async (path, body) => {
    const res = await fetchFor(path)(`${opts.baseUrl}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      redirect: "manual", // P110: a paid request is never re-sent to another URL
    });
    if (res.status >= 300 && res.status < 400) {
      throw new Error(`Plexa ${path} answered HTTP ${res.status} (redirect) — not followed; nothing was re-sent`);
    }
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      /* non-JSON body (e.g. some 402 pages) — leave null; tools surface the status */
    }
    if (res.ok && (isPaymentRequiredBody(json) || res.headers.has("PAYMENT-REQUIRED"))) {
      throw new Error(
        `Plexa ${path} answered HTTP ${res.status} with an x402 payment-required challenge instead of a result`,
      );
    }
    return { status: res.status, json };
  };
}
