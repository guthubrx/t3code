/* oxlint-disable t3code/no-untranslated-copy -- Local French Bridget UI copy */
export type BridgetActivityKind = "graph" | "task" | "auto";

export interface BridgetActivityRef {
  readonly kind: BridgetActivityKind;
  readonly ref: string;
  readonly shortLabel: string;
}

export interface BridgetActivityCardStepState {
  readonly step_id: string;
  readonly state: string;
  readonly engine?: string | null;
  readonly machine_id?: string | null;
}

export interface BridgetActivityCardActiveStep {
  readonly step_id: string;
  readonly state: string;
  readonly engine?: string | null;
  readonly model?: string | null;
  readonly machine_id?: string | null;
  readonly iteration?: number | null;
  readonly max_iterations?: number | null;
  readonly phase?: string | null;
  readonly last_gate_passed?: boolean | null;
  readonly last_verdict?: string | null;
  readonly error?: string | null;
}

export interface BridgetActivityCard {
  readonly status: "ok";
  readonly kind: "graph" | "task";
  readonly id: string;
  readonly short_id: string;
  readonly title: string;
  readonly state: string;
  readonly is_active: boolean;
  readonly project?: string | null;
  readonly counts?: {
    readonly total?: number;
    readonly completed?: number;
    readonly running?: number;
    readonly failed_or_skipped?: number;
    readonly waiting_dependencies?: number;
    readonly cancelled?: number;
  };
  readonly steps_total?: number;
  readonly step_states?: ReadonlyArray<BridgetActivityCardStepState>;
  readonly active_step?: BridgetActivityCardActiveStep | null;
  readonly engine?: string | null;
  readonly model?: string | null;
  readonly machine_id?: string | null;
  readonly phase_label?: string | null;
  readonly graph_link?: { readonly graph_id: string; readonly step_id: string } | null;
  readonly error?: string | null;
  readonly duration_secs?: number | null;
  readonly tokens_total?: number;
  readonly estimated_cost_usd?: number | null;
  readonly console_url: string;
  readonly drawer_url: string;
}

const GRAPH_INLINE_PATTERN = /^graph-[0-9a-f]{6,32}$/i;

/** Detects an inline Bridget graph ID (`graph-389dcd07`, full or prefix >= 6 hex chars). */
export function parseBridgetInlineActivityRef(raw: string): BridgetActivityRef | null {
  const trimmed = raw.trim();
  if (!GRAPH_INLINE_PATTERN.test(trimmed)) return null;
  const normalized = trimmed.toLowerCase();
  const hex = normalized.slice("graph-".length);
  return {
    kind: "graph",
    ref: normalized,
    shortLabel: `graph-${hex.slice(0, 8)}`,
  };
}

/** Detects a Bridget local console deep-link URL (`http://127.0.0.1:4747/?view=activity&graph=...`). */
export function parseBridgetConsoleHref(href: string): BridgetActivityRef | null {
  let parsed: URL;
  try {
    parsed = new URL(href);
  } catch {
    return null;
  }
  if (
    parsed.protocol !== "http:" ||
    (parsed.hostname !== "127.0.0.1" && parsed.hostname !== "localhost")
  ) {
    return null;
  }
  const graph = parsed.searchParams.get("graph")?.trim();
  if (graph && /^[a-z0-9_-]{6,128}$/i.test(graph)) {
    const hex = graph.startsWith("graph-") ? graph.slice("graph-".length) : graph;
    return {
      kind: "graph",
      ref: graph,
      shortLabel: graph.startsWith("graph-") ? `graph-${hex.slice(0, 8)}` : graph.slice(0, 14),
    };
  }
  const task = parsed.searchParams.get("task")?.trim();
  if (task && /^[a-z0-9_-]{6,128}$/i.test(task)) {
    return {
      kind: "task",
      ref: task,
      shortLabel: task.slice(0, 8),
    };
  }
  return null;
}

function buildBridgetConsoleProxyBase(httpBaseUrl: string | null): string {
  const base = (httpBaseUrl ?? "").replace(/\/+$/, "");
  return `${base}/api/bridget-console`;
}

export function buildBridgetDrawerUrl(options: {
  readonly httpBaseUrl: string | null;
  readonly theme: "light" | "dark";
  readonly target?: { readonly kind: BridgetActivityKind; readonly id: string } | null;
  readonly query?: string | null;
  readonly bearerToken?: string | null;
}): string {
  const params = new URLSearchParams({
    view: "activity",
    embed: "drawer",
    theme: options.theme,
  });
  if (options.target?.id) {
    if (options.target.kind === "task") params.set("task", options.target.id);
    else params.set("graph", options.target.id);
  }
  if (options.query?.trim()) {
    params.set("q", options.query.trim());
  }
  const hash = options.bearerToken ? `#t3t=${encodeURIComponent(options.bearerToken)}` : "";
  return `${buildBridgetConsoleProxyBase(options.httpBaseUrl)}/?${params.toString()}${hash}`;
}

export function buildExternalBridgetConsoleUrl(
  target?: { readonly kind: BridgetActivityKind; readonly id: string } | null,
): string {
  const params = new URLSearchParams({ view: "activity" });
  if (target?.id) {
    if (target.kind === "task") params.set("task", target.id);
    else params.set("graph", target.id);
  }
  return `http://127.0.0.1:4747/?${params.toString()}`;
}

type CardResult =
  | { readonly ok: true; readonly card: BridgetActivityCard }
  | {
      readonly ok: false;
      readonly reason: "not_found" | "ambiguous" | "unavailable";
      readonly message: string;
    };

interface CacheEntry {
  readonly result: CardResult;
  readonly expiresAt: number;
}

const cardCache = new Map<string, CacheEntry>();
const inflightCards = new Map<string, Promise<CardResult>>();

export function getCachedBridgetActivityCard(
  httpBaseUrl: string | null,
  ref: string,
  kind: BridgetActivityKind = "auto",
): CardResult | null {
  const key = `${httpBaseUrl ?? ""}|${kind}|${ref}`;
  const entry = cardCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cardCache.delete(key);
    return null;
  }
  return entry.result;
}

export async function fetchBridgetActivityCard(
  httpBaseUrl: string | null,
  ref: string,
  kind: BridgetActivityKind = "auto",
  force = false,
  bearerToken: string | null = null,
): Promise<CardResult> {
  const key = `${httpBaseUrl ?? ""}|${kind}|${ref}`;
  if (!force) {
    const cached = getCachedBridgetActivityCard(httpBaseUrl, ref, kind);
    if (cached) return cached;
  }
  const existing = inflightCards.get(key);
  if (existing) return existing;

  const url = `${buildBridgetConsoleProxyBase(httpBaseUrl)}/api/activity/card?ref=${encodeURIComponent(ref)}&kind=${encodeURIComponent(kind)}`;
  const promise = (async (): Promise<CardResult> => {
    try {
      const resp = await fetch(url, {
        method: "GET",
        // Desktop packaged Electron authenticates via Bearer header and receives `Access-Control-Allow-Origin: *`,
        // so `credentials: "include"` must only be used for cookie-backed browser sessions.
        credentials: bearerToken ? "same-origin" : "include",
        ...(bearerToken ? { headers: { Authorization: `Bearer ${bearerToken}` } } : {}),
        cache: "no-store",
      });
      const data = (await resp.json().catch(() => null)) as
        | BridgetActivityCard
        | { error?: string; message?: string }
        | null;
      if (resp.ok && data && "status" in data && data.status === "ok") {
        const ttl = data.is_active ? 15_000 : 120_000;
        const result: CardResult = { ok: true, card: data };
        cardCache.set(key, { result, expiresAt: Date.now() + ttl });
        return result;
      }
      const errCode = data && "error" in data ? data.error : undefined;
      const errMsg =
        (data && "message" in data && data.message) ||
        (resp.status === 404
          ? "Graphe introuvable dans Bridget."
          : resp.status === 409
            ? "Préfixe ambigu : plusieurs graphes correspondent."
            : "Console Bridget indisponible.");
      const reason: "not_found" | "ambiguous" | "unavailable" =
        resp.status === 404
          ? "not_found"
          : resp.status === 409 || errCode === "ambiguous_prefix"
            ? "ambiguous"
            : "unavailable";
      const ttl = reason === "unavailable" ? 10_000 : 60_000;
      const result: CardResult = { ok: false, reason, message: errMsg };
      cardCache.set(key, { result, expiresAt: Date.now() + ttl });
      return result;
    } catch {
      const result: CardResult = {
        ok: false,
        reason: "unavailable",
        message: "Console Bridget locale injoignable.",
      };
      cardCache.set(key, { result, expiresAt: Date.now() + 10_000 });
      return result;
    } finally {
      inflightCards.delete(key);
    }
  })();

  inflightCards.set(key, promise);
  return promise;
}
