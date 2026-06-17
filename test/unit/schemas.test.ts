import { describe, it, expect } from "vitest";
import { z } from "zod";
import {
  quoteInputShape,
  pretradeInputShape,
  QUOTE_TOOL_DESCRIPTION,
  PRETRADE_TOOL_DESCRIPTION,
} from "../../src/schemas.js";

describe("MCP tool input schemas", () => {
  it("quote shape parses a valid input and rejects a missing token", () => {
    const schema = z.object(quoteInputShape);
    expect(schema.safeParse({ tokenIn: "0xA", tokenOut: "0xB", sizeIn: "1" }).success).toBe(true);
    expect(schema.safeParse({ tokenIn: "0xA", sizeIn: "1" }).success).toBe(false); // tokenOut required
  });

  it("pretrade shape parses a valid input and rejects a missing token", () => {
    const schema = z.object(pretradeInputShape);
    expect(schema.safeParse({ token: "0xT" }).success).toBe(true);
    expect(schema.safeParse({ sizeUSD: "1000" }).success).toBe(false);
  });

  it("descriptions state price + 'not financial advice' (machine-facing contract)", () => {
    expect(QUOTE_TOOL_DESCRIPTION).toContain("$0.02");
    expect(QUOTE_TOOL_DESCRIPTION).toMatch(/not financial advice/i);
    expect(PRETRADE_TOOL_DESCRIPTION).toContain("$0.05");
    expect(PRETRADE_TOOL_DESCRIPTION).toMatch(/not financial advice/i);
  });
});
