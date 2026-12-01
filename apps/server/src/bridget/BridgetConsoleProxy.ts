import * as NodeOS from "node:os";
import { AuthOrchestrationOperateScope, AuthOrchestrationReadScope } from "@t3tools/contracts";
import * as Config from "effect/Config";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import {
  HttpClient,
  HttpClientRequest,
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";

import { authenticateMediaRequest } from "../auth/http.ts";
import { requestUrl } from "../requestUrl.ts";

export const BRIDGET_CONSOLE_PROXY_PREFIX = "/api/bridget-console";

// Static console UI shell assets contain no private data; all `/api/*` endpoints remain strictly authenticated.
const STATIC_CONSOLE_SHELL_PATHS: ReadonlySet<string> = new Set([
  "/",
  "/favicon.svg",
  "/favicon.ico",
  "/assets/bridget-logo.svg",
  "/assets/styles.css",
  "/assets/app.js",
  "/assets/api.js",
  "/assets/logos.js",
  "/assets/views/accounts.js",
  "/assets/views/activity.js",
  "/assets/views/machines.js",
  "/assets/views/settings.js",
  "/assets/views/usage.js",
]);

const IFRAME_BEARER_BOOTSTRAP_SCRIPT = `<script>(function(){var K="t3_bridget_proxy_bearer";if(location.hash&&location.hash.indexOf("#t3t=")===0){try{sessionStorage.setItem(K,decodeURIComponent(location.hash.slice(5)));}catch(e){}try{history.replaceState(null,"",location.pathname+location.search);}catch(e){}}var origFetch=window.fetch.bind(window);window.fetch=function(input,init){var tok="";try{tok=sessionStorage.getItem(K)||"";}catch(e){}if(!tok)return origFetch(input,init);var urlStr=typeof input==="string"?input:(input&&typeof input.url==="string"?input.url:"");try{var u=new URL(urlStr,document.baseURI);if(u.origin===location.origin){var nextInit=Object.assign({},init);var hdrs=new Headers(init&&init.headers?init.headers:(input&&input.headers?input.headers:undefined));if(!hdrs.has("Authorization"))hdrs.set("Authorization","Bearer "+tok);nextInit.headers=hdrs;return origFetch(input,nextInit);}}catch(e){}return origFetch(input,init);};})();</script>`;

const BridgetPersistentSessionSchema = Schema.Struct({
  version: Schema.Literal(1),
  port: Schema.Number,
  session_id: Schema.String,
  client_token: Schema.String,
});

type BridgetPersistentSession = typeof BridgetPersistentSessionSchema.Type;

const decodePersistentSession = Schema.decodeUnknownOption(
  Schema.fromJsonString(BridgetPersistentSessionSchema),
);

let cachedSession: { path: string; mtimeMs: number; session: BridgetPersistentSession } | null =
  null;

const readBridgetConsoleSession = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const bridgetHomeConfig = Config.option(Config.String("BRIDGET_HOME"));
  const customHomeOption = yield* bridgetHomeConfig.pipe(
    Effect.orElseSucceed(() => Option.none<string>()),
  );
  const customHome = Option.isSome(customHomeOption) ? customHomeOption.value.trim() : "";
  const base =
    customHome.length > 0 ? customHome : path.join(NodeOS.homedir(), ".cache", "bridget-core");
  const sessionPath = path.join(base, "console-session.json");
  const stat = yield* fileSystem.stat(sessionPath).pipe(Effect.orElseSucceed(() => null));
  if (stat === null || stat.type !== "File") {
    return null;
  }
  const mtimeMs = Option.isSome(stat.mtime) ? stat.mtime.value.getTime() : 0;
  if (
    cachedSession !== null &&
    cachedSession.path === sessionPath &&
    cachedSession.mtimeMs === mtimeMs
  ) {
    return cachedSession.session;
  }
  const raw = yield* fileSystem.readFileString(sessionPath).pipe(Effect.orElseSucceed(() => null));
  if (raw === null) return null;
  const decoded = decodePersistentSession(raw);
  if (Option.isNone(decoded)) {
    return null;
  }
  const parsed = decoded.value;
  if (
    Number.isInteger(parsed.port) &&
    parsed.port > 0 &&
    parsed.port <= 65_535 &&
    parsed.session_id.length > 0 &&
    parsed.client_token.length > 0
  ) {
    cachedSession = { path: sessionPath, mtimeMs, session: parsed };
    return parsed;
  }
  return null;
});

export function sanitizeBridgetConsoleSubpath(pathname: string): string | null {
  if (pathname === BRIDGET_CONSOLE_PROXY_PREFIX) {
    return "/";
  }
  if (!pathname.startsWith(`${BRIDGET_CONSOLE_PROXY_PREFIX}/`)) {
    return null;
  }
  const rest = pathname.slice(BRIDGET_CONSOLE_PROXY_PREFIX.length);
  if (rest.includes("\0") || rest.includes("\\") || /(?:^|\/)\.\.(?:\/|$)/.test(rest)) {
    return null;
  }
  return rest.length === 0 ? "/" : rest;
}

export function injectBridgetIframeBearerBootstrap(html: string): string {
  const headClose = html.indexOf("</head>");
  if (headClose === -1) {
    return `${IFRAME_BEARER_BOOTSTRAP_SCRIPT}${html}`;
  }
  return `${html.slice(0, headClose)}${IFRAME_BEARER_BOOTSTRAP_SCRIPT}${html.slice(headClose)}`;
}

function unavailableResponse(wantsHtml: boolean, detail: string) {
  if (wantsHtml) {
    const escaped = detail.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    return HttpServerResponse.text(
      `<!doctype html><html lang="fr"><head><meta charset="utf-8" /><style>body{margin:0;padding:24px;font:13px/1.5 -apple-system,BlinkMacSystemFont,sans-serif;color:#94a3b8;background:transparent}.box{border:1px dashed rgba(148,163,184,.35);border-radius:8px;padding:16px}strong{color:#e2e8f0;display:block;margin-bottom:6px}code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}</style></head><body><div class="box"><strong>Console Bridget locale indisponible</strong><div>${escaped}</div><div style="margin-top:8px">Démarrez le service local (<code>com.bridget.console</code> ou <code>bridget ui --persistent</code>) puis rechargez ce volet.</div></div></body></html>`,
      {
        status: 503,
        contentType: "text/html; charset=utf-8",
        headers: { "cache-control": "no-store" },
      },
    );
  }
  return HttpServerResponse.text(
    JSON.stringify({
      error: "console_unavailable",
      message: detail,
    }),
    {
      status: 503,
      contentType: "application/json; charset=utf-8",
      headers: { "cache-control": "no-store" },
    },
  );
}

const proxyHandler = Effect.gen(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const url = requestUrl(request);
  if (Option.isNone(url)) {
    return HttpServerResponse.text("Bad Request", { status: 400 });
  }
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "POST") {
    return HttpServerResponse.text("Method Not Allowed", { status: 405 });
  }

  // Enforce trailing slash on root mount so relative ./assets/ and ./api/ URLs resolve under /api/bridget-console/.
  if (url.value.pathname === BRIDGET_CONSOLE_PROXY_PREFIX && method === "GET") {
    return HttpServerResponse.redirect(`${BRIDGET_CONSOLE_PROXY_PREFIX}/${url.value.search}`, {
      status: 307,
    });
  }

  const upstreamPath = sanitizeBridgetConsoleSubpath(url.value.pathname);
  if (upstreamPath === null) {
    return HttpServerResponse.text("Invalid path", { status: 400 });
  }

  const isStaticShellAsset = method === "GET" && STATIC_CONSOLE_SHELL_PATHS.has(upstreamPath);
  if (!isStaticShellAsset) {
    yield* authenticateMediaRequest(
      method === "POST" ? AuthOrchestrationOperateScope : AuthOrchestrationReadScope,
    );
  }

  const wantsHtml =
    upstreamPath === "/" || (request.headers.accept ?? "").toLowerCase().includes("text/html");
  const session = yield* readBridgetConsoleSession;
  if (session === null) {
    return unavailableResponse(
      wantsHtml,
      "Fichier de session console Bridget absent (~/.cache/bridget-core/console-session.json).",
    );
  }

  const upstreamOrigin = `http://127.0.0.1:${session.port}`;
  const upstreamUrl = `${upstreamOrigin}${upstreamPath}${url.value.search}`;
  const headers: Record<string, string> = {
    cookie: `bridget_console_sid_${session.port}=${session.session_id}`,
    "x-bridget-token": session.client_token,
    "sec-fetch-site": "same-origin",
  };
  let upstreamReq =
    method === "POST" ? HttpClientRequest.post(upstreamUrl) : HttpClientRequest.get(upstreamUrl);
  if (method === "POST") {
    headers.origin = upstreamOrigin;
    const reqCt = request.headers["content-type"] ?? "application/json";
    const bodyBytes = yield* request.arrayBuffer.pipe(
      Effect.orElseSucceed(() => new ArrayBuffer(0)),
    );
    upstreamReq = HttpClientRequest.bodyUint8Array(upstreamReq, new Uint8Array(bodyBytes), reqCt);
  }
  upstreamReq = HttpClientRequest.setHeaders(upstreamReq, headers);

  const client = yield* HttpClient.HttpClient;
  const upstream = yield* client.execute(upstreamReq).pipe(
    Effect.timeout(Duration.seconds(8)),
    Effect.orElseSucceed(() => null),
  );

  if (upstream === null) {
    return unavailableResponse(
      wantsHtml,
      `Impossible de joindre la console Bridget sur ${upstreamOrigin}.`,
    );
  }

  const payload = yield* upstream.arrayBuffer.pipe(Effect.orElseSucceed(() => new ArrayBuffer(0)));
  const contentType = upstream.headers["content-type"] ?? "application/octet-stream";
  const responseHeaders: Record<string, string> = {
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  };
  const location = upstream.headers.location;
  if (location && location.startsWith("/")) {
    responseHeaders.location = `${BRIDGET_CONSOLE_PROXY_PREFIX}${location}`;
  }

  if (upstreamPath === "/" && upstream.status === 200 && contentType.includes("text/html")) {
    const html = injectBridgetIframeBearerBootstrap(new TextDecoder().decode(payload));
    return HttpServerResponse.text(html, {
      status: upstream.status,
      contentType,
      headers: responseHeaders,
    });
  }

  return HttpServerResponse.uint8Array(new Uint8Array(payload), {
    status: upstream.status,
    contentType,
    headers: responseHeaders,
  });
});

export const layer = Layer.mergeAll(
  HttpRouter.add("GET", BRIDGET_CONSOLE_PROXY_PREFIX, proxyHandler),
  HttpRouter.add("GET", `${BRIDGET_CONSOLE_PROXY_PREFIX}/*`, proxyHandler),
  HttpRouter.add("POST", `${BRIDGET_CONSOLE_PROXY_PREFIX}/*`, proxyHandler),
);
