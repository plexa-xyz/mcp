import { privateKeyToAccount } from "viem/accounts";
import { x402Client } from "@x402/core/client";
import { registerExactEvmScheme } from "@x402/evm/exact/client";
import { wrapFetchWithPayment } from "@x402/fetch";

/**
 * The x402-paying HTTP caller for the Plexa public API.
 *
 * x402-in-MCP mechanism [Coinbase x402 docs https://docs.cdp.coinbase.com/x402/mcp-server]:
 * MCP has NO native payment. This server acts as an x402 CLIENT — it wraps `fetch`
 * so that a `402 Payment Required` is paid automatically: it reads the payment
 * requirements, signs a USDC EIP-3009 authorization with the configured wallet,
 * and retries. Plexa returns the response ONLY after the payment settles on-chain
 * (settle-before-serve). Plexa NEVER sees the key — signing is local.
 *
 * The wallet key comes from an env var the developer sets in their MCP client
 * config (AGENT_WALLET_KEY). It is read once into a viem account and never logged,
 * stored, or transmitted anywhere but the local signature.
 *
 * payNetworkCaip2 forces payment on the chain the wallet is funded on: the 402
 * challenge may advertise several networks (Base/Polygon/Arbitrum); without a
 * selector @x402 picks the first. We pick the configured chain so the operator
 * funds ONE wallet on ONE chain.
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

export function buildEndpointCaller(opts: {
  baseUrl: string;
  walletKey?: string;
  /** CAIP-2 of the chain to PAY on (the chain the wallet is funded on). */
  payNetworkCaip2?: `eip155:${number}`;
}): EndpointCaller {
  let doFetch: typeof fetch = fetch;

  if (opts.walletKey) {
    const account = privateKeyToAccount(opts.walletKey as `0x${string}`);
    const selector = opts.payNetworkCaip2
      ? (_v: number, reqs: Array<{ network: string }>) => {
          const m = reqs.find((r) => r.network === opts.payNetworkCaip2);
          if (!m) {
            throw new Error(
              `Plexa 402 does not offer payment on ${opts.payNetworkCaip2}; ` +
                `fund the wallet on a supported chain or change CHAIN.`,
            );
          }
          return m;
        }
      : undefined;
    const client = new x402Client(selector as never);
    registerExactEvmScheme(client, { signer: account });
    doFetch = wrapFetchWithPayment(fetch, client);
    log(`x402 payer configured: ${account.address} (pay on ${opts.payNetworkCaip2 ?? "first advertised network"})`);
  } else {
    log("no AGENT_WALLET_KEY set — paid calls will return HTTP 402 (configure a funded wallet to use the tools)");
  }

  return async (path, body) => {
    const res = await doFetch(`${opts.baseUrl}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      /* non-JSON body (e.g. some 402 pages) — leave null; tools surface the status */
    }
    return { status: res.status, json };
  };
}
