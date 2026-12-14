"use client";

import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { courtierChangelog, type TourStep } from "@/lib/broker/changelog";

/**
 * Visite guidée des nouveautés : la note « Quoi de neuf » la lance, puis elle
 * emmène le courtier de page en page et éclaire chaque nouveauté là où elle
 * vit. Les étapes sont écrites dans lib/broker/changelog.ts, à côté de la note ;
 * les éléments éclairés portent un attribut `data-tour`.
 *
 * Pendant la visite, la page est en lecture seule (un voile bloque les clics) :
 * on montre, on ne fait pas faire. Ouvrir un email ou un menu sous le voile
 * laisserait une fenêtre à moitié visible.
 */
export const PRODUCT_TOUR_EVENT = "courtier:product-tour";

type Session = { steps: TourStep[]; clientHref: string | null };
type Found = { index: number; el: HTMLElement | null };
type Geometry = {
  left: number;
  top: number;
  width: number;
  height: number;
  vw: number;
  vh: number;
};

const CLIENT_PAGE = /^\/courtier\/clients\/[0-9a-f-]{36}$/i;
const CARD_WIDTH = 344;
/** Marge autour de l'élément éclairé. */
const HOLE_PAD = 8;
/** Hauteur de la barre du haut (sticky) : rien d'éclairé ne doit passer dessous. */
const HEADER = 72;
/** Une page met parfois du temps à venir (chargement serveur). */
const NAVIGATION_TIMEOUT = 12_000;
/** La cible vient avec la page (parfois après son squelette de chargement). */
const TARGET_TIMEOUT = 8_000;
/** Présente mais masquée (menu du compte sur mobile) : inutile d'attendre. */
const HIDDEN_GRACE = 600;

function stepHref(step: TourStep, clientHref: string | null) {
  if (!step.route) return null;
  return step.route.kind === "client" ? clientHref : step.route.path;
}

function tourNodes(target: string) {
  return document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`);
}

/** La première occurrence affichée : la sidebar bureau est masquée sur mobile. */
function findVisible(target: string) {
  for (const node of tourNodes(target)) {
    const r = node.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return node;
  }
  return null;
}

/** Amène l'élément (et la place de la carte) à l'écran, sans toucher à ce qui y est déjà. */
function bringIntoView(el: HTMLElement, smooth: boolean) {
  const r = el.getBoundingClientRect();
  const vh = window.innerHeight;
  if (r.top >= HEADER && r.bottom <= vh - 16) return;
  const room = vh - HEADER - 24;
  const delta =
    r.height <= room
      ? r.top - (HEADER + Math.max(0, (room - r.height) / 2))
      : r.top - HEADER - HOLE_PAD - 4;
  window.scrollBy({ top: delta, behavior: smooth ? "smooth" : "auto" });
}

/** Sous l'élément, sinon au-dessus, sinon à côté, sinon dans le coin. */
function placeCard(g: Geometry, cardHeight: number) {
  const M = 16;
  const GAP = 14;
  const hole = {
    left: g.left - HOLE_PAD,
    top: g.top - HOLE_PAD,
    right: g.left + g.width + HOLE_PAD,
    bottom: g.top + g.height + HOLE_PAD,
  };
  const clampX = (x: number) =>
    Math.min(Math.max(x, M), g.vw - CARD_WIDTH - M);
  const clampY = (y: number) =>
    Math.min(Math.max(y, HEADER), g.vh - cardHeight - M);

  if (g.vh - hole.bottom >= cardHeight + GAP + M) {
    return { left: clampX(hole.left), top: hole.bottom + GAP };
  }
  if (hole.top - HEADER >= cardHeight + GAP) {
    return { left: clampX(hole.left), top: hole.top - GAP - cardHeight };
  }
  if (g.vw - hole.right >= CARD_WIDTH + GAP + M) {
    return { left: hole.right + GAP, top: clampY(hole.top) };
  }
  if (hole.left >= CARD_WIDTH + GAP + M) {
    return { left: hole.left - GAP - CARD_WIDTH, top: clampY(hole.top) };
  }
  return { left: g.vw - CARD_WIDTH - M, top: g.vh - cardHeight - M };
}

const DIM = "color-mix(in oklab, var(--brand-navy-900) 50%, transparent)";

export function ProductTour() {
  const router = useRouter();
  const pathname = usePathname();
  const reduceMotion = useReducedMotion() ?? false;

  const [session, setSession] = React.useState<Session | null>(null);
  const [index, setIndex] = React.useState(0);
  const [found, setFound] = React.useState<Found | null>(null);
  const [geometry, setGeometry] = React.useState<Geometry | null>(null);
  const [gliding, setGliding] = React.useState(false);
  const [cardHeight, setCardHeight] = React.useState(220);

  const pathnameRef = React.useRef(pathname);
  const pushedRef = React.useRef(-1);
  const primaryRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    pathnameRef.current = pathname;
  });

  const steps = session?.steps ?? [];
  const step = steps[index] ?? null;
  const ready = session !== null && found?.index === index;
  const target = ready ? found.el : null;
  const isLast = index === steps.length - 1;

  const finish = React.useCallback(() => {
    setSession(null);
    setFound(null);
    setGeometry(null);
  }, []);

  // ── Lancement (depuis la note « Quoi de neuf ») ───────────────────────────
  React.useEffect(() => {
    async function start() {
      const tour = courtierChangelog[0]?.tour;
      if (!tour?.length) return;

      // Les étapes « fiche client » se jouent sur la fiche ouverte ; sinon sur
      // le premier dossier du portefeuille. Sans aucun dossier, on les saute.
      let clientHref: string | null = null;
      if (tour.some((s) => s.route?.kind === "client")) {
        if (CLIENT_PAGE.test(pathnameRef.current)) {
          clientHref = pathnameRef.current;
        } else {
          try {
            const res = await fetch("/api/broker/clients", { cache: "no-store" });
            const data = (await res.json()) as {
              clients?: { id: string; type: string }[];
            };
            const first = data.clients?.find((c) => c.type !== "carrier");
            if (first) clientHref = `/courtier/clients/${first.id}`;
          } catch {
            // Hors ligne : la visite se fait sans les étapes de la fiche.
          }
        }
      }

      pushedRef.current = -1;
      setIndex(0);
      setFound(null);
      setGeometry(null);
      setSession({
        steps: tour.filter((s) => s.route?.kind !== "client" || clientHref),
        clientHref,
      });
    }

    const onStart = () => void start();
    window.addEventListener(PRODUCT_TOUR_EVENT, onStart);
    return () => window.removeEventListener(PRODUCT_TOUR_EVENT, onStart);
  }, []);

  // ── Aller sur la bonne page, puis trouver l'élément à éclairer ────────────
  React.useEffect(() => {
    if (!session || !step) return;
    const href = stepHref(step, session.clientHref);

    if (href && pathname !== href) {
      if (pushedRef.current !== index) {
        pushedRef.current = index;
        router.push(href);
      }
      // La page ne vient pas : l'explication s'affiche quand même.
      const timer = window.setTimeout(
        () => setFound({ index, el: null }),
        NAVIGATION_TIMEOUT,
      );
      return () => window.clearTimeout(timer);
    }

    const startedAt = performance.now();
    let timer = 0;
    const look = () => {
      const el = step.target ? findVisible(step.target) : null;
      const elapsed = performance.now() - startedAt;
      const hiddenHere =
        !!step.target && elapsed > HIDDEN_GRACE && tourNodes(step.target).length > 0;
      if (el || !step.target || hiddenHere || elapsed > TARGET_TIMEOUT) {
        if (el) bringIntoView(el, !reduceMotion);
        setFound({ index, el });
        if (el && !reduceMotion) {
          setGliding(true);
          window.setTimeout(() => setGliding(false), 420);
        }
        return;
      }
      timer = window.setTimeout(look, 120);
    };
    timer = window.setTimeout(look, 0);
    return () => window.clearTimeout(timer);
  }, [session, step, index, pathname, router, reduceMotion]);

  // ── Suivre l'élément (défilement, redimensionnement, rendu) ───────────────
  React.useEffect(() => {
    if (!target || !step?.target) return;
    const name = step.target;
    let el = target;
    let frame = 0;
    let last = "";
    const tick = () => {
      // Un nouveau rendu a pu remplacer le nœud : on reprend le suivant.
      if (!el.isConnected) el = findVisible(name) ?? el;
      const r = el.getBoundingClientRect();
      const next: Geometry = {
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
        vw: window.innerWidth,
        vh: window.innerHeight,
      };
      const key = Object.values(next)
        .map((v) => Math.round(v))
        .join(",");
      if (key !== last) {
        last = key;
        setGeometry(next);
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [target, step]);

  // ── Clavier, retour arrière du navigateur ─────────────────────────────────
  React.useEffect(() => {
    if (!session) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish();
      } else if (event.key === "ArrowRight" && ready) {
        event.preventDefault();
        if (isLast) finish();
        else setIndex((i) => i + 1);
      } else if (event.key === "ArrowLeft" && ready && index > 0) {
        event.preventDefault();
        setIndex((i) => i - 1);
      }
    };
    // Le courtier reprend la main sur la navigation : la visite s'efface.
    const onPop = () => finish();
    window.addEventListener("keydown", onKey);
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("popstate", onPop);
    };
  }, [session, ready, isLast, index, finish]);

  React.useEffect(() => {
    if (ready) primaryRef.current?.focus({ preventScroll: true });
  }, [ready, index]);

  const measureCard = React.useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(() => setCardHeight(node.offsetHeight));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  if (!session || !step) return null;

  const spotlight = target && geometry ? geometry : null;
  const mobile = spotlight ? spotlight.vw < 640 : false;
  const anchored = spotlight && !mobile ? placeCard(spotlight, cardHeight) : null;
  const glide = gliding
    ? "left 380ms cubic-bezier(0.16,1,0.3,1), top 380ms cubic-bezier(0.16,1,0.3,1), width 380ms cubic-bezier(0.16,1,0.3,1), height 380ms cubic-bezier(0.16,1,0.3,1)"
    : "none";
  const titleId = `product-tour-title-${index}`;

  return createPortal(
    <div className="fixed inset-0 z-[80]">
      {/* Bloque la page : la visite montre, elle ne fait pas faire. */}
      <div className="absolute inset-0" aria-hidden />

      <AnimatePresence initial={!reduceMotion}>
        {spotlight ? (
          <motion.div
            key="spotlight"
            aria-hidden
            className="pointer-events-none absolute rounded-[12px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            style={{
              left: spotlight.left - HOLE_PAD,
              top: spotlight.top - HOLE_PAD,
              width: spotlight.width + HOLE_PAD * 2,
              height: spotlight.height + HOLE_PAD * 2,
              transition: glide,
              boxShadow: `0 0 0 2px var(--accent), 0 0 0 7px color-mix(in oklab, var(--accent) 22%, transparent), 0 0 0 9999px ${DIM}`,
            }}
          />
        ) : (
          <motion.div
            key="dim"
            aria-hidden
            className="pointer-events-none absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            style={{ background: DIM }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence mode="wait" initial={!reduceMotion}>
        {ready ? (
          <motion.div
            key={`card-${index}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={reduceMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: 4 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className={
              anchored
                ? "absolute rounded-xl border"
                : spotlight
                  ? "absolute inset-x-3 bottom-3 rounded-xl border"
                  : "absolute inset-x-3 bottom-3 rounded-xl border sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[344px] sm:-translate-x-1/2 sm:-translate-y-1/2"
            }
            style={{
              ...(anchored
                ? {
                    left: anchored.left,
                    top: anchored.top,
                    width: CARD_WIDTH,
                    transition: glide,
                  }
                : null),
              maxWidth: "calc(100vw - 24px)",
              background: "var(--bg-surface)",
              borderColor: "var(--border-1)",
              boxShadow: "var(--shadow-lg)",
            }}
          >
            <div ref={measureCard}>
              <div className="px-5 pb-4 pt-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="fd-eyebrow">
                    Visite guidée · {index + 1} sur {steps.length}
                  </p>
                  <div className="flex items-center gap-1" aria-hidden>
                    {steps.map((s, i) => (
                      <span
                        key={s.title}
                        className="h-1 rounded-full transition-all duration-200"
                        style={{
                          width: i === index ? 14 : 5,
                          background:
                            i <= index ? "var(--accent)" : "var(--border-strong)",
                        }}
                      />
                    ))}
                  </div>
                </div>
                <h2
                  id={titleId}
                  className="mt-2 text-[17px] font-semibold leading-snug tracking-[-0.01em] text-[var(--fg-1)]"
                  style={{ fontFamily: "var(--font-heading)" }}
                >
                  {step.title}
                </h2>
                <p className="mt-1.5 text-[13px] leading-[1.6] text-[var(--fg-2)]">
                  {step.body}
                </p>
                {step.tip ? (
                  <p
                    className="mt-3 rounded-md border-l-2 px-3 py-2 text-[12.5px] leading-[1.55] text-[var(--fg-3)]"
                    style={{
                      borderColor: "var(--accent)",
                      background: "var(--bg-sunken)",
                    }}
                  >
                    {step.tip}
                  </p>
                ) : null}
              </div>

              <div
                className="flex items-center justify-between gap-2 border-t px-5 py-3"
                style={{ borderColor: "var(--border-1)" }}
              >
                {isLast ? (
                  <span />
                ) : (
                  <button
                    type="button"
                    onClick={finish}
                    className="text-[12.5px] font-medium text-[var(--fg-3)] transition-colors duration-150 hover:text-[var(--fg-1)]"
                  >
                    Passer la visite
                  </button>
                )}
                <div className="flex items-center gap-2">
                  {index > 0 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setIndex((i) => i - 1)}
                    >
                      <ArrowLeft />
                      Précédent
                    </Button>
                  ) : null}
                  <Button
                    ref={primaryRef}
                    type="button"
                    size="sm"
                    onClick={() => (isLast ? finish() : setIndex((i) => i + 1))}
                  >
                    {isLast ? "Terminer" : "Suivant"}
                    {isLast ? null : <ArrowRight />}
                  </Button>
                </div>
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15, delay: 0.25 }}
            className="absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border px-3.5 py-2 text-[12.5px] text-[var(--fg-2)]"
            style={{
              background: "var(--bg-surface)",
              borderColor: "var(--border-1)",
              boxShadow: "var(--shadow-md)",
            }}
          >
            <Loader2 className="size-3.5 animate-spin" />
            Un instant…
            <button
              type="button"
              onClick={finish}
              className="ml-1 text-[var(--fg-3)] underline-offset-2 hover:underline"
            >
              Annuler
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  );
}
