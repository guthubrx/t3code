/* oxlint-disable t3code/no-untranslated-copy -- Local French Bridget UI copy */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ProjectId, ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { ExternalLink, List, MessagesSquare, RefreshCw, Workflow } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useRenderedAppearance } from "../hooks/useTheme";
import { buildBridgetDrawerUrl, buildExternalBridgetConsoleUrl } from "../lib/bridgetConsole";
import { readLocalApi } from "../localApi";
import { useRightPanelStore } from "../rightPanelStore";
import { usePreparedConnection } from "../state/session";
import { cn } from "../lib/utils";
import { BridgetPanel } from "./BridgetPanel";
import { Button } from "./ui/button";

function openExternalConsole(url: string) {
  const api = readLocalApi();
  if (api?.shell?.openExternal) {
    void api.shell.openExternal(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

function resolveOrigin(httpBaseUrl: string | null): string {
  if (!httpBaseUrl) return window.location.origin;
  try {
    return new URL(httpBaseUrl).origin;
  } catch {
    return window.location.origin;
  }
}

export function BridgetConsolePanel(props: {
  readonly threadRef: ScopedThreadRef;
  readonly environmentId: EnvironmentId | null;
  readonly threadId: ThreadId | null;
  readonly projectId: ProjectId | null;
  readonly projectName?: string | null;
  readonly visible: boolean;
}) {
  const threadKey = scopedThreadKey(props.threadRef);
  const target = useRightPanelStore(
    (state) => state.bridgetActivityTargetByThreadKey[threadKey] ?? null,
  );
  const prepared = usePreparedConnection(props.environmentId);
  const httpBaseUrl = Option.isSome(prepared) ? prepared.value.httpBaseUrl : null;
  const bearerToken =
    Option.isSome(prepared) && prepared.value.httpAuthorization?._tag === "Bearer"
      ? prepared.value.httpAuthorization.token
      : null;
  const resolvedTheme = useRenderedAppearance();
  const [subTabOverride, setSubTabOverride] = useState<{
    readonly tab: "activity" | "threads";
    readonly forNonce: number;
  }>({ tab: "activity", forNonce: target?.nonce ?? 0 });
  const [listModeForNonce, setListModeForNonce] = useState<number | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const iframeLoadedRef = useRef(false);
  const targetNonce = target?.nonce ?? 0;

  // Clicking a graph chip increments target.nonce, automatically bringing the user back to Activité & Graphes.
  const subTab = subTabOverride.forNonce === targetNonce ? subTabOverride.tab : "activity";
  const isShowingList = listModeForNonce === targetNonce;

  const iframeOrigin = resolveOrigin(httpBaseUrl);
  const sameOriginFrame = iframeOrigin === window.location.origin;

  const effectiveTarget = isShowingList
    ? null
    : target
      ? { kind: target.kind, id: target.id }
      : null;

  // In same-origin mode, freeze mount target so subsequent clicks use instant postMessage without reload.
  const [mountSnapshot] = useState(() => ({
    target: effectiveTarget,
    theme: resolvedTheme,
  }));

  const iframeSrc = (() => {
    const base = buildBridgetDrawerUrl({
      httpBaseUrl,
      theme: sameOriginFrame ? mountSnapshot.theme : resolvedTheme,
      target: sameOriginFrame ? mountSnapshot.target : effectiveTarget,
      query: (sameOriginFrame ? mountSnapshot.target : effectiveTarget)
        ? null
        : (props.projectName ?? null),
      bearerToken,
    });
    if (reloadNonce <= 0) return base;
    const hashIdx = base.indexOf("#");
    if (hashIdx === -1) return `${base}&_r=${reloadNonce}`;
    return `${base.slice(0, hashIdx)}&_r=${reloadNonce}${base.slice(hashIdx)}`;
  })();

  // Sync graph selection live via postMessage when same-origin.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- pushes selected graph to embedded same-origin Bridget console iframe
  useEffect(() => {
    if (!sameOriginFrame || !iframeLoadedRef.current) return;
    const frameWin = iframeRef.current?.contentWindow;
    if (!frameWin) return;
    if (isShowingList) {
      frameWin.postMessage({ type: "bridget:list", query: props.projectName ?? "" }, iframeOrigin);
    } else if (target) {
      frameWin.postMessage(
        { type: "bridget:select", kind: target.kind, id: target.id },
        iframeOrigin,
      );
    }
  }, [sameOriginFrame, isShowingList, target, props.projectName, iframeOrigin]);

  // Sync theme live via postMessage when same-origin.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- pushes theme preference to embedded same-origin Bridget console iframe
  useEffect(() => {
    if (!sameOriginFrame || !iframeLoadedRef.current) return;
    const frameWin = iframeRef.current?.contentWindow;
    if (!frameWin) return;
    frameWin.postMessage({ type: "bridget:theme", theme: resolvedTheme }, iframeOrigin);
  }, [sameOriginFrame, resolvedTheme, iframeOrigin]);

  if (!props.visible) return null;

  const externalUrl = buildExternalBridgetConsoleUrl(effectiveTarget);

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 px-2.5 py-1.5">
        <div
          className="inline-flex items-center rounded-md bg-muted/60 p-0.5"
          role="tablist"
          aria-label="Vues Bridget"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "activity"}
            onClick={() => setSubTabOverride({ tab: "activity", forNonce: targetNonce })}
            className={cn(
              "inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium transition-colors",
              subTab === "activity"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Workflow className="size-3.5" />
            Activité &amp; Graphes
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "threads"}
            onClick={() => setSubTabOverride({ tab: "threads", forNonce: targetNonce })}
            className={cn(
              "inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium transition-colors",
              subTab === "threads"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <MessagesSquare className="size-3.5" />
            Fils partagés
          </button>
        </div>

        {subTab === "activity" ? (
          <div className="flex items-center gap-1">
            <Button
              size="xs"
              variant="ghost"
              aria-label="Afficher la liste des graphes"
              onClick={() => setListModeForNonce(targetNonce)}
            >
              <List className="size-3.5" />
              <span className="hidden sm:inline">Liste</span>
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label="Recharger la console Bridget"
              onClick={() => {
                iframeLoadedRef.current = false;
                setReloadNonce((n) => n + 1);
              }}
            >
              <RefreshCw className="size-3.5" />
            </Button>
            <Button
              size="xs"
              variant="ghost"
              aria-label="Ouvrir la console Bridget en plein écran"
              onClick={() => openExternalConsole(externalUrl)}
            >
              <ExternalLink className="size-3.5" />
              <span className="hidden sm:inline">Console</span>
            </Button>
          </div>
        ) : null}
      </div>

      {subTab === "activity" ? (
        <div className="relative min-h-0 flex-1">
          {httpBaseUrl ? (
            /* oxlint-disable-next-line react/iframe-missing-sandbox -- trusted local Bridget console served via authenticated same-origin proxy */
            <iframe
              ref={iframeRef}
              title="Console Bridget : Activité et Graphes"
              src={iframeSrc}
              className="h-full w-full border-0 bg-transparent"
              onLoad={() => {
                iframeLoadedRef.current = true;
                const frameWin = iframeRef.current?.contentWindow;
                if (frameWin && sameOriginFrame) {
                  frameWin.postMessage(
                    { type: "bridget:theme", theme: resolvedTheme },
                    iframeOrigin,
                  );
                }
              }}
            />
          ) : (
            <div className="flex h-full items-center justify-center p-4 text-xs text-muted-foreground">
              Connexion au serveur local en cours...
            </div>
          )}
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-hidden">
          <BridgetPanel
            environmentId={props.environmentId}
            threadId={props.threadId}
            projectId={props.projectId}
            visible={props.visible && subTab === "threads"}
          />
        </div>
      )}
    </div>
  );
}
