import { describe, expect, it } from "vite-plus/test";
import {
  BRIDGET_CONSOLE_PROXY_PREFIX,
  injectBridgetIframeBearerBootstrap,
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

describe("BridgetConsoleProxy.injectBridgetIframeBearerBootstrap", () => {
  it("injects the bearer bootstrap script before </head>", () => {
    const html = "<!doctype html><html><head><title>Bridget</title></head><body>ok</body></html>";
    const injected = injectBridgetIframeBearerBootstrap(html);
    expect(injected).toContain("t3_bridget_proxy_bearer");
    expect(injected.indexOf("t3_bridget_proxy_bearer")).toBeLessThan(injected.indexOf("</head>"));
    expect(injected).toContain("<body>ok</body>");
  });

  it("prepends the script when </head> is absent", () => {
    const injected = injectBridgetIframeBearerBootstrap("<div>ok</div>");
    expect(injected.startsWith("<script>")).toBe(true);
    expect(injected.endsWith("<div>ok</div>")).toBe(true);
  });
});
