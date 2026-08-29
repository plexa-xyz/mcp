import { createRequire } from "node:module";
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
/**
 * P82 — 🔴 ВЕРСИЯ СЕРВЕРА ЧИТАЕТСЯ ИЗ `package.json`, А НЕ НАБИРАЕТСЯ ЛИТЕРАЛОМ.
 *
 * Хвост P64 §6: литерал `0.1.0` не менялся с первой публикации и уехал в
 * 0.1.4…0.1.8 — MCP-хост показывал версию сервера `0.1.0` независимо от того,
 * какой пакет установлен. Нашлось только потому, что проверялся АРТЕФАКТ
 * (`tools/list` установленного пакета), а не исходник.
 *
 * Теперь номер один на весь пакет: `npm version` меняет его в единственном месте,
 * и разъехаться ему не с чем. `createRequire` — потому что пакет собирается в
 * ESM, а `package.json` лежит на уровень выше `dist/`.
 */
const SERVER_VERSION: string = (() => {
  try {
    const req = createRequire(import.meta.url);
    const v = (req("../package.json") as { version?: string }).version;
    return typeof v === "string" && v.length > 0 ? v : "0.0.0-unknown";
  } catch {
    // M6: не смогли прочитать — говорим это вслух номером, а не выдумываем красивый
    return "0.0.0-unknown";
  }
})();

export function buildMcpServer(call: EndpointCaller, ctx: ToolContext): McpServer {
  const server = new McpServer({ name: "plexa", version: SERVER_VERSION });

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
