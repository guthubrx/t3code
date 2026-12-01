import { describe, expect, it } from "vite-plus/test";
import {
  BRIDGET_CONSOLE_PROXY_PREFIX,
  sanitizeBridgetConsoleSubpath,
} from "./BridgetConsoleProxy.ts";

describe("BridgetConsoleProxy.sanitizeBridgetConsoleSubpath", () => {
  it("normalizes root and nested valid paths", () => {
    expect(sanitizeBridgetConsoleSubpath(BRIDGET_CONSOLE_PROXY_PREFIX)).toBe("/");
    expect(sanitizeBridgetConsoleSubpath(`${BRIDGET_CONSOLE_PROXY_PREFIX}/`)).toBe("/");
    expect(sanitizeBridgetConsoleSubpath(`${BRIDGET_CONSOLE_PROXY_PREFIX}/assets/app.js`)).toBe(
      "/assets/app.js",
    );
    expect(sanitizeBridgetConsoleSubpath(`${BRIDGET_CONSOLE_PROXY_PREFIX}/api/activity/card`)).toBe(
      "/api/activity/card",
    );
  });

  it("rejects traversal, null bytes, backslashes and unrelated prefixes", () => {
    expect(sanitizeBridgetConsoleSubpath("/api/other")).toBeNull();
    expect(sanitizeBridgetConsoleSubpath(`${BRIDGET_CONSOLE_PROXY_PREFIX}/../secret`)).toBeNull();
    expect(
      sanitizeBridgetConsoleSubpath(`${BRIDGET_CONSOLE_PROXY_PREFIX}/assets/../../etc/passwd`),
    ).toBeNull();
    expect(sanitizeBridgetConsoleSubpath(`${BRIDGET_CONSOLE_PROXY_PREFIX}/foo\\bar`)).toBeNull();
    expect(sanitizeBridgetConsoleSubpath(`${BRIDGET_CONSOLE_PROXY_PREFIX}/foo\0bar`)).toBeNull();
  });
});
