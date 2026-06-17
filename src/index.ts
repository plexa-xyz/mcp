#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { resolveChain } from "./chains.js";
import { buildEndpointCaller } from "./client.js";
import { buildMcpServer } from "./server.js";

/**
 * Plexa MCP server entrypoint (stdio transport). Configured entirely via env:
 *   PLEXA_BASE_URL   public API base (default https://api.getplexa.com)
 *   AGENT_WALLET_KEY funded wallet private key — pays per call, signs locally,
 *                    NEVER sent to Plexa or logged. (Legacy alias: PLEXA_PAYER_KEY.)
 *   CHAIN            base | polygon | arbitrum (default base) — the chain the
 *                    wallet is funded on; quotes and payment default to it.
 *
 * IMPORTANT: stdout is the MCP JSON-RPC channel — all diagnostics go to STDERR.
 */
function log(msg: string): void {
  process.stderr.write(`[plexa-mcp] ${msg}\n`);
}

async function main(): Promise<void> {
  const baseUrl = (process.env.PLEXA_BASE_URL ?? "https://api.getplexa.com").replace(/\/$/, "");
  const walletKey = (process.env.AGENT_WALLET_KEY ?? process.env.PLEXA_PAYER_KEY)?.trim() || undefined;
  const chain = resolveChain(process.env.CHAIN);

  log(`starting; base=${baseUrl} chain=${chain.key}`);
  const call = buildEndpointCaller({ baseUrl, walletKey, payNetworkCaip2: chain.caip2 });
  const server = buildMcpServer(call, { chain: chain.key });
  await server.connect(new StdioServerTransport());
  log("connected over stdio (tools: plexa_quote, plexa_pretrade_check)");
}

main().catch((e) => {
  log(`fatal: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
