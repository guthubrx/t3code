import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  buildBridgetDrawerUrl,
  buildExternalBridgetConsoleUrl,
  fetchBridgetActivityCard,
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
    expect(
      buildBridgetDrawerUrl({
        httpBaseUrl: "http://127.0.0.1:3773/",
        theme: "dark",
        target: { kind: "graph", id: "graph-389dcd07" },
        bearerToken: "tok+abc/123",
      }),
    ).toBe(
      "http://127.0.0.1:3773/api/bridget-console/?view=activity&embed=drawer&theme=dark&graph=graph-389dcd07#t3t=tok%2Babc%2F123",
    );
    expect(buildExternalBridgetConsoleUrl({ kind: "graph", id: "graph-389dcd07" })).toBe(
      "http://127.0.0.1:4747/?view=activity&graph=graph-389dcd07",
    );
  });
});

describe("fetchBridgetActivityCard auth transport", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uses Bearer header and same-origin credentials when bearerToken is provided", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "ok",
          kind: "graph",
          id: "graph-389dcd078ccc4999a2f7e96457b49ab2",
          short_id: "graph-389dcd07",
          title: "Perf Lot 9",
          state: "completed",
          is_active: false,
          console_url: "http://127.0.0.1:4747/?view=activity&graph=graph-389dcd07",
          drawer_url: "http://127.0.0.1:4747/?view=activity&graph=graph-389dcd07&embed=drawer",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchBridgetActivityCard(
      "http://127.0.0.1:3773",
      "graph-389dcd07",
      "graph",
      true,
      "desktop-bearer-token",
    );
    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:3773/api/bridget-console/api/activity/card?ref=graph-389dcd07&kind=graph",
      expect.objectContaining({
        method: "GET",
        credentials: "same-origin",
        headers: { Authorization: "Bearer desktop-bearer-token" },
      }),
    );
  });

  it("falls back to cookie credentials when bearerToken is null", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "not_found", message: "Absent" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchBridgetActivityCard(
      "http://127.0.0.1:3773",
      "graph-00000000",
      "graph",
      true,
      null,
    );
    expect(result).toEqual({ ok: false, reason: "not_found", message: "Absent" });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.credentials).toBe("include");
    expect(init.headers).toBeUndefined();
  });
});
