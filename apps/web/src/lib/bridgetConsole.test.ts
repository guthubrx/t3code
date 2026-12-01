import { describe, expect, it } from "vite-plus/test";
import {
  buildBridgetDrawerUrl,
  buildExternalBridgetConsoleUrl,
  parseBridgetConsoleHref,
  parseBridgetInlineActivityRef,
} from "./bridgetConsole";

describe("bridgetConsole helpers", () => {
  it("parses short and full graph IDs from inline code", () => {
    expect(parseBridgetInlineActivityRef("graph-389dcd07")).toEqual({
      kind: "graph",
      ref: "graph-389dcd07",
      shortLabel: "graph-389dcd07",
    });
    expect(parseBridgetInlineActivityRef("graph-389dcd07aaaaaaaaaaaaaaaaaaaaaaaa")).toEqual({
      kind: "graph",
      ref: "graph-389dcd07aaaaaaaaaaaaaaaaaaaaaaaa",
      shortLabel: "graph-389dcd07",
    });
    expect(parseBridgetInlineActivityRef("graph-123")).toBeNull();
    expect(parseBridgetInlineActivityRef("739a26bb")).toBeNull();
    expect(parseBridgetInlineActivityRef("Perf Lot 9")).toBeNull();
  });

  it("parses local Bridget console deep-link URLs for graphs and tasks", () => {
    expect(
      parseBridgetConsoleHref(
        "http://127.0.0.1:4747/?view=activity&graph=graph-389dcd07aaaaaaaaaaaaaaaaaaaaaaaa",
      ),
    ).toEqual({
      kind: "graph",
      ref: "graph-389dcd07aaaaaaaaaaaaaaaaaaaaaaaa",
      shortLabel: "graph-389dcd07",
    });
    expect(
      parseBridgetConsoleHref(
        "http://localhost:4747/?view=activity&task=739a26bb-1111-4111-8111-111111111111",
      ),
    ).toEqual({
      kind: "task",
      ref: "739a26bb-1111-4111-8111-111111111111",
      shortLabel: "739a26bb",
    });
    expect(parseBridgetConsoleHref("https://example.com/?graph=graph-389dcd07")).toBeNull();
  });

  it("builds proxied drawer URLs and external console URLs", () => {
    expect(
      buildBridgetDrawerUrl({
        httpBaseUrl: "http://127.0.0.1:3773/",
        theme: "dark",
        target: { kind: "graph", id: "graph-389dcd07" },
      }),
    ).toBe(
      "http://127.0.0.1:3773/api/bridget-console/?view=activity&embed=drawer&theme=dark&graph=graph-389dcd07",
    );
    expect(buildExternalBridgetConsoleUrl({ kind: "graph", id: "graph-389dcd07" })).toBe(
      "http://127.0.0.1:4747/?view=activity&graph=graph-389dcd07",
    );
  });
});
