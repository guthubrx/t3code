/* oxlint-disable t3code/no-untranslated-copy -- Local French Bridget UI copy */
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { Copy, ExternalLink, PanelRightOpen, Workflow } from "lucide-react";
import { useEffect, useState, type MouseEvent } from "react";

import {
  buildExternalBridgetConsoleUrl,
  fetchBridgetActivityCard,
  getCachedBridgetActivityCard,
  type BridgetActivityCard,
  type BridgetActivityRef,
} from "../../lib/bridgetConsole";
import { namedClipboardTarget, writeTextToClipboard } from "../../hooks/useCopyToClipboard";
import { readLocalApi } from "../../localApi";
import { useRightPanelStore } from "../../rightPanelStore";
import { usePreparedConnection } from "../../state/session";
import { cn } from "../../lib/utils";
import { ContextChip, ContextChipLabel } from "../ContextChip";
import { PreviewCard, PreviewCardPopup, PreviewCardTrigger } from "../ui/preview-card";

const STATE_PRESENTATION: Record<
  string,
  { readonly label: string; readonly dot: string; readonly badge: string }
> = {
  running: {
    label: "En cours",
    dot: "bg-primary animate-pulse",
    badge: "bg-primary/15 text-primary border-primary/30",
  },
  launching: {
    label: "Lancement",
    dot: "bg-primary animate-pulse",
    badge: "bg-primary/15 text-primary border-primary/30",
  },
  working: {
    label: "En cours",
    dot: "bg-primary animate-pulse",
    badge: "bg-primary/15 text-primary border-primary/30",
  },
  completed: {
    label: "Terminé",
    dot: "bg-diff-addition",
    badge: "bg-diff-addition/15 text-diff-addition border-diff-addition/30",
  },
  result_available: {
    label: "Terminée",
    dot: "bg-diff-addition",
    badge: "bg-diff-addition/15 text-diff-addition border-diff-addition/30",
  },
  partial_failure: {
    label: "Partiel",
    dot: "bg-warning",
    badge: "bg-warning/15 text-warning border-warning/30",
  },
  failed: {
    label: "Échec",
    dot: "bg-destructive",
    badge: "bg-destructive/15 text-destructive border-destructive/30",
  },
  cancelled: {
    label: "Annulé",
    dot: "bg-muted-foreground",
    badge: "bg-muted text-muted-foreground border-border",
  },
};

function fmtSecs(secs: number | null | undefined): string {
  if (secs == null || Number.isNaN(secs)) return "";
  const s = Math.max(0, Math.round(secs));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m < 60 ? `${m}m ${r}s` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

function fmtTokens(n: number | undefined): string {
  if (!n) return "";
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)} M tok`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)} k tok`;
  return `${n} tok`;
}

function fmtCost(usd: number | null | undefined): string {
  if (usd == null || Number.isNaN(usd)) return "";
  return usd < 0.01 ? `~$${usd.toFixed(4)}` : `~$${usd.toFixed(2)}`;
}

function stepSegClass(state: string): string {
  if (state === "completed") return "bg-diff-addition";
  if (state === "running" || state === "launching") return "bg-primary animate-pulse";
  if (state === "failed" || state === "cancelled") return "bg-destructive";
  if (state.startsWith("skipped")) return "bg-muted-foreground/40";
  return "bg-muted-foreground/20";
}

function openExternalUrl(url: string) {
  const api = readLocalApi();
  if (api?.shell?.openExternal) {
    void api.shell.openExternal(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

export function BridgetActivityChip(props: {
  readonly activityRef: BridgetActivityRef;
  readonly label?: string | null;
  readonly threadRef?: ScopedThreadRef | undefined;
  readonly environmentId?: EnvironmentId | undefined;
}) {
  const resolvedEnvId = props.threadRef?.environmentId ?? props.environmentId ?? null;
  const prepared = usePreparedConnection(resolvedEnvId);
  const httpBaseUrl = Option.isSome(prepared) ? prepared.value.httpBaseUrl : null;
  const bearerToken =
    Option.isSome(prepared) && prepared.value.httpAuthorization?._tag === "Bearer"
      ? prepared.value.httpAuthorization.token
      : null;
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const initialCached = getCachedBridgetActivityCard(
    httpBaseUrl,
    props.activityRef.ref,
    props.activityRef.kind,
  );
  const [cardState, setCardState] = useState<{
    readonly card: BridgetActivityCard | null;
    readonly errorMsg: string | null;
    readonly settled: boolean;
  }>({
    card: initialCached?.ok ? initialCached.card : null,
    errorMsg: initialCached && !initialCached.ok ? initialCached.message : null,
    settled: initialCached !== null,
  });

  // Fetches lightweight Bridget card summary for inline status dot and hover preview.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads asynchronous Bridget card metadata from the local proxy
  useEffect(() => {
    let cancelled = false;
    const cached = getCachedBridgetActivityCard(
      httpBaseUrl,
      props.activityRef.ref,
      props.activityRef.kind,
    );
    const shouldForceRefresh = open && Boolean(cached?.ok && cached.card.is_active);
    if (cached && !shouldForceRefresh) {
      return;
    }
    if (httpBaseUrl === null) {
      return;
    }
    void fetchBridgetActivityCard(
      httpBaseUrl,
      props.activityRef.ref,
      props.activityRef.kind,
      shouldForceRefresh,
      bearerToken,
    ).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setCardState({ card: res.card, errorMsg: null, settled: true });
      } else {
        setCardState((prev) => ({ card: prev.card, errorMsg: res.message, settled: true }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [httpBaseUrl, bearerToken, props.activityRef.ref, props.activityRef.kind, open]);

  const { card, errorMsg, settled } = cardState;
  const targetKind = card?.kind ?? props.activityRef.kind;
  const targetId = card?.id ?? props.activityRef.ref;
  const externalUrl =
    card?.console_url ?? buildExternalBridgetConsoleUrl({ kind: targetKind, id: targetId });
  const stateInfo = card ? STATE_PRESENTATION[card.state] : null;
  const chipLabel = props.label?.trim() || props.activityRef.shortLabel;

  const openInRightPanel = () => {
    if (props.threadRef) {
      useRightPanelStore.getState().openBridgetActivity(props.threadRef, {
        kind: targetKind,
        id: targetId,
      });
      setOpen(false);
      return;
    }
    openExternalUrl(externalUrl);
  };

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.metaKey || event.ctrlKey || event.shiftKey) {
      openExternalUrl(externalUrl);
      return;
    }
    openInRightPanel();
  };

  const stepStates = card?.step_states ?? [];
  const completedCount =
    card?.counts?.completed ?? stepStates.filter((s) => s.state === "completed").length;
  const totalCount = card?.counts?.total ?? card?.steps_total ?? stepStates.length;
  const activeStep = card?.active_step ?? null;
  const durStr = fmtSecs(card?.duration_secs);
  const tokStr = fmtTokens(card?.tokens_total);
  const costStr = fmtCost(card?.estimated_cost_usd);

  return (
    <PreviewCard open={open} onOpenChange={setOpen}>
      <PreviewCardTrigger
        delay={180}
        closeDelay={120}
        render={
          <ContextChip
            kind="thread"
            render={
              <button
                type="button"
                onClick={handleClick}
                className="inline-flex items-center gap-1 rounded bg-muted/60 px-1.5 py-0.5 font-mono text-xs ring-1 ring-border/70 transition-colors hover:bg-muted"
                aria-label={`Graphe Bridget ${chipLabel}${stateInfo ? ` (${stateInfo.label})` : ""}`}
              />
            }
          >
            {stateInfo ? (
              <span
                aria-hidden
                className={cn("inline-block size-1.5 shrink-0 rounded-full", stateInfo.dot)}
              />
            ) : null}
            <Workflow className="size-3.5 shrink-0 opacity-80" aria-hidden />
            <ContextChipLabel>{chipLabel}</ContextChipLabel>
          </ContextChip>
        }
      />
      <PreviewCardPopup side="top" align="start" className="w-80">
        {!settled && !card ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Workflow className="size-3.5 animate-pulse" />
            <span>Lecture de {props.activityRef.shortLabel}…</span>
          </div>
        ) : card ? (
          <div className="flex flex-col gap-2.5 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold text-foreground">{card.title}</div>
                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-2xs text-muted-foreground">
                  <span>{card.short_id}</span>
                  {card.project ? <span>· {card.project}</span> : null}
                </div>
              </div>
              {stateInfo ? (
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-2xs font-semibold",
                    stateInfo.badge,
                  )}
                >
                  <span className={cn("size-1.5 rounded-full", stateInfo.dot)} />
                  {stateInfo.label}
                </span>
              ) : null}
            </div>

            {card.kind === "graph" && totalCount > 0 ? (
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-2xs text-muted-foreground">
                  <span>
                    Progression : {completedCount}/{totalCount} étape{totalCount > 1 ? "s" : ""}
                  </span>
                  {activeStep?.iteration && activeStep?.max_iterations ? (
                    <span className="font-mono">
                      It. {activeStep.iteration}/{activeStep.max_iterations}
                    </span>
                  ) : null}
                </div>
                <div className="flex h-1.5 w-full gap-1 overflow-hidden rounded-full bg-muted/50 p-0.5">
                  {stepStates.slice(0, 16).map((st) => (
                    <span
                      key={st.step_id}
                      aria-label={`${st.step_id} : ${st.state}`}
                      className={cn("h-full flex-1 rounded-full", stepSegClass(st.state))}
                    />
                  ))}
                </div>
              </div>
            ) : null}

            {activeStep ? (
              <div className="rounded-md border border-border/70 bg-muted/35 px-2.5 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono font-medium text-foreground">
                    {activeStep.step_id}
                  </span>
                  {activeStep.last_gate_passed != null ? (
                    <span
                      className={cn(
                        "shrink-0 font-mono text-2xs font-semibold",
                        activeStep.last_gate_passed ? "text-diff-addition" : "text-destructive",
                      )}
                    >
                      {activeStep.last_gate_passed ? "Gate ✓" : "Gate ✕"}
                    </span>
                  ) : activeStep.phase ? (
                    <span className="shrink-0 font-mono text-2xs text-muted-foreground">
                      {activeStep.phase}
                    </span>
                  ) : null}
                </div>
                <div className="mt-0.5 truncate text-2xs text-muted-foreground">
                  {[
                    activeStep.engine,
                    activeStep.model,
                    activeStep.machine_id ? `@ ${activeStep.machine_id}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "Exécution Bridget"}
                </div>
                {activeStep.error ? (
                  <div className="mt-1 line-clamp-2 font-mono text-2xs text-destructive">
                    {activeStep.error}
                  </div>
                ) : null}
              </div>
            ) : card.error ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 font-mono text-2xs text-destructive">
                {card.error}
              </div>
            ) : null}

            {durStr || tokStr || costStr ? (
              <div className="flex items-center gap-2 font-mono text-2xs text-muted-foreground">
                {[durStr, tokStr, costStr].filter(Boolean).join(" · ")}
              </div>
            ) : null}

            <div className="flex items-center gap-1.5 border-t border-border/60 pt-2">
              {props.threadRef ? (
                <button
                  type="button"
                  onClick={openInRightPanel}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-primary/15 px-2.5 py-1.5 text-2xs font-medium text-primary transition-colors hover:bg-primary/25"
                >
                  <PanelRightOpen className="size-3.5" />
                  Ouvrir dans le volet
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => openExternalUrl(externalUrl)}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-border/70 bg-background/70 px-2 py-1.5 text-2xs font-medium text-foreground transition-colors hover:bg-muted"
                aria-label="Ouvrir dans la console Bridget plein écran"
              >
                <ExternalLink className="size-3" />
                Console
              </button>
              <button
                type="button"
                onClick={() => {
                  void writeTextToClipboard(
                    targetId,
                    namedClipboardTarget("identifiant Bridget"),
                  ).then((ok) => {
                    if (ok) {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1200);
                    }
                  });
                }}
                className="inline-flex items-center justify-center rounded-md border border-border/70 bg-background/70 p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-label={copied ? "Identifiant copié" : `Copier ${targetId}`}
              >
                <Copy className="size-3" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="font-mono font-medium text-foreground">
              {props.activityRef.shortLabel}
            </div>
            <div className="text-muted-foreground">
              {errorMsg ?? "Aperçu Bridget indisponible."}
            </div>
            <div className="flex items-center gap-1.5 pt-1">
              {props.threadRef ? (
                <button
                  type="button"
                  onClick={openInRightPanel}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-border/70 bg-muted/50 px-2 py-1 text-2xs font-medium text-foreground hover:bg-muted"
                >
                  <PanelRightOpen className="size-3.5" />
                  Ouvrir le volet Bridget
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => openExternalUrl(externalUrl)}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-border/70 px-2 py-1 text-2xs text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <ExternalLink className="size-3" />
                Console
              </button>
            </div>
          </div>
        )}
      </PreviewCardPopup>
    </PreviewCard>
  );
}
