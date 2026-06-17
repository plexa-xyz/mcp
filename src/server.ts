import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  quoteInputShape,
  pretradeInputShape,
  QUOTE_TOOL_DESCRIPTION,
  PRETRADE_TOOL_DESCRIPTION,
  type QuoteToolArgs,
  type PretradeToolArgs,
} from "./schemas.js";
import { runQuoteTool, runPretradeTool, type ToolContext } from "./tools.js";
import type { EndpointCaller } from "./client.js";

/**
 * Plexa MCP server — exposes the two paid Plexa endpoints as agent tools:
 *   plexa_quote          → POST /v1/quote          ($0.02)
 *   plexa_pretrade_check → POST /v1/pretrade/check  ($0.05)
 *
 * Pure client of the public API. No engine, no pricing, no verdict logic here.
 */
export function buildMcpServer(call: EndpointCaller, ctx: ToolContext): McpServer {
  const server = new McpServer({ name: "plexa", version: "0.1.0" });

  server.registerTool(
    "plexa_quote",
    { title: "Plexa executable quote", description: QUOTE_TOOL_DESCRIPTION, inputSchema: quoteInputShape },
    (args) => runQuoteTool(args as QuoteToolArgs, call, ctx),
  );

  server.registerTool(
    "plexa_pretrade_check",
    { title: "Plexa pre-trade safety check", description: PRETRADE_TOOL_DESCRIPTION, inputSchema: pretradeInputShape },
    (args) => runPretradeTool(args as PretradeToolArgs, call, ctx),
  );

  return server;
}
