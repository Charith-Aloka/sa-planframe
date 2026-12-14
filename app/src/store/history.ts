// Back and forward, as in a browser: the places visited in this window, and a way to go back to them. A place is
// the page on screen (the section, the diagram or the inside of a symbol, the use case, the tab, the Security or
// Build page, the feature in the editor), with what was selected there. Selecting something else on the same page
// is not a new place: it updates the one there, so Back returns to the page as it was left: what was selected, how
// far it was scrolled (the page, the side panel, the file view), where the drawn diagram was moved and zoomed to, and
// the zoom of a list of layers. The list is kept for this window's session only, and starts again when another
// project opens.

import { useSyncExternalStore } from "react";
import { elementById } from "../model/paths";
import { scenarioById } from "../model/scenarios";
import type { SecPage } from "../model/security";
import { useStore, type Activity, type AiMode, type BuildPage, type Lens } from "./useStore";

export type Place = {
  activity: Activity;
  markdownPath: string | null;
  viewId: string;
  useCase: string | null;
  ucTab: "sequence" | "data";
  lens: Lens;
  secPage: SecPage;
  buildPage: BuildPage;
  featureView: "editor" | "board" | "diagram";
  shownFeature: string | null;
  aiMode: AiMode;
  aiStep: 1 | 2 | 3;
  overviewFrom: string | null;
  sel: string | null;
};

/** How a page was left: how far each scrolling area was scrolled, the drawn diagram's position and zoom, a list's zoom. */
type Saved = {
  scroll: Record<string, [left: number, top: number]>;
  viewport?: { view: string; x: number; y: number; zoom: number };
  zoom?: number;
};
type Entry = Place & { saved: Saved };

type State = ReturnType<typeof useStore.getState>;

const placeOf = (s: State): Place => ({
  activity: s.activity, markdownPath: s.markdownPath, viewId: s.viewId, useCase: s.useCase, ucTab: s.ucTab, lens: s.lens, secPage: s.secPage,
  buildPage: s.buildPage, featureView: s.featureView, shownFeature: s.shownFeature, aiMode: s.aiMode, aiStep: s.aiStep, overviewFrom: s.overviewFrom, sel: s.sel,
});

/** What makes two places different pages; the selection only does in the Features editor, where it is the page. */
function pageKey(p: Place): string {
  const parts: (string | null)[] = [p.activity];
  if (p.activity === "markdown") return `${p.activity}|${p.markdownPath ?? ""}`;
  if (p.activity === "security") parts.push(p.secPage);
  else if (p.activity === "build") parts.push(p.buildPage, p.buildPage === "diagram" ? p.viewId : null);
  else if (p.activity === "ai") parts.push(p.aiMode, String(p.aiStep));
  else if (p.activity === "features" && p.featureView !== "diagram") parts.push(p.featureView, p.featureView === "editor" ? p.sel : null);
  else {
    if (p.activity === "features") parts.push("diagram", p.shownFeature);
    parts.push(p.viewId, p.lens, p.useCase, p.useCase ? p.ucTab : null);
  }
  return parts.join("|");
}

const MAX = 100;
let list: Entry[] = [];
let at = -1;
let projectKey = "";
let going = false;
let pending = false;
let version = 0;
/** Where Back or Forward has just gone, for the pages coming up to take their zoom and position from. */
let arrival: { index: number; saved: Saved; nonce: number } | null = null;
const listeners = new Set<() => void>();
const changed = () => {
  version++;
  listeners.forEach((l) => l());
};

/** Keep the place on screen: a new one after the current (dropping what was ahead), or the current one updated. */
function record() {
  pending = false;
  const s = useStore.getState();
  const key = s.source?.id ?? `window:${s.project.name}`;
  const place = placeOf(s);
  // Saving a window's project to a folder gives it a folder of its own: still the same project.
  const saved = projectKey === `window:${s.project.name}` && !!s.source;
  if (key !== projectKey && saved) projectKey = key;
  if (key !== projectKey) {
    projectKey = key;
    list = [{ ...place, saved: { scroll: {} } }];
    at = 0;
    going = false;
    arrival = null;
    return changed();
  }
  if (going) {
    // Arrived where Back or Forward went: keep the place as it came out, with how it was left.
    going = false;
    list[at] = { ...place, saved: list[at].saved };
    return changed();
  }
  const here = list[at];
  if (here && pageKey(here) === pageKey(place)) {
    list[at] = { ...place, saved: here.saved };
    return;
  }
  // A new page starts as it opens, not as an earlier visit left it.
  arrival = null;
  list = [...list.slice(0, at + 1), { ...place, saved: { scroll: {} } }].slice(-MAX);
  at = list.length - 1;
  changed();
}

// ---------------------------------------------------------------- how a page was left

/** Where an element sits in the page, as tags, first classes and positions among its like: the same on another visit. */
function pathOf(el: Element): string {
  const parts: string[] = [];
  for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) {
    const cls = e.classList[0] ?? "";
    const like = e.parentElement ? [...e.parentElement.children].filter((c) => c.tagName === e?.tagName && (c.classList[0] ?? "") === cls) : [e];
    parts.unshift(`${e.tagName.toLowerCase()}.${cls}:${Math.max(0, like.indexOf(e))}`);
  }
  return parts.join(">");
}

function elementAt(path: string): Element | null {
  let e: Element | null = document.body;
  for (const part of path.split(">")) {
    const m = /^([a-z0-9-]+)\.([^:]*):(\d+)$/.exec(part);
    if (!m || !e) return null;
    const [, tag, cls, n] = m;
    e = [...e.children].filter((c) => c.tagName.toLowerCase() === tag && (c.classList[0] ?? "") === cls)[Number(n)] ?? null;
  }
  return e;
}

/** The place on screen now, kept up to date first. */
function current(): Entry | undefined {
  if (pending) record();
  return list[at];
}

/** Scroll each area back to where it was. The page draws in a moment, and long lists a little later: try a few times. */
function restoreScroll(scroll: Saved["scroll"]) {
  const todo = Object.entries(scroll);
  if (!todo.length) return;
  for (const wait of [0, 60, 150, 300, 600]) {
    setTimeout(() => {
      for (const [path, [left, top]] of todo) {
        const el = elementAt(path);
        if (el && (el.scrollLeft !== left || el.scrollTop !== top)) el.scrollTo({ left, top, behavior: "instant" as ScrollBehavior });
      }
    }, wait);
  }
}

/** The drawn diagram was moved or zoomed: keep where, for Back to come back to. */
export function noteViewport(view: string, vp: { x: number; y: number; zoom: number }) {
  const here = current();
  if (here && !going) here.saved.viewport = { view, ...vp };
}

/** Where to show this diagram when Back or Forward has just come to it; null when it opens as usual. */
export function arrivedViewport(view: string): { x: number; y: number; zoom: number } | null {
  const v = arrival && arrival.index === at ? arrival.saved.viewport : undefined;
  return v && v.view === view ? { x: v.x, y: v.y, zoom: v.zoom } : null;
}

/** A list's zoom changed (the layers inside a service, a use case's sequence). */
export function noteZoom(zoom: number) {
  const here = current();
  if (here && !going) here.saved.zoom = zoom;
}

/** The zoom a list had when Back or Forward has just come to its page; undefined when it opens as usual. */
export function arrivedZoom(): number | undefined {
  return arrival && arrival.index === at ? arrival.saved.zoom : undefined;
}

/** Changes each time Back or Forward arrives somewhere, for a diagram already on screen to take its position. */
export function useArrival(): number {
  useSyncExternalStore(subscribe, () => version);
  return arrival?.nonce ?? 0;
}

let started = false;
/** Start keeping the places: once, when the window starts. */
export function startHistory() {
  if (started) return;
  started = true;
  record();
  // How far each area of the page is scrolled, kept with the place on screen.
  document.addEventListener(
    "scroll",
    (e) => {
      const el = e.target instanceof Element ? e.target : document.scrollingElement;
      const here = !going ? current() : undefined;
      if (!el || !here || el.closest(".react-flow")) return;
      const path = pathOf(el);
      if (el.scrollLeft || el.scrollTop) here.saved.scroll[path] = [el.scrollLeft, el.scrollTop];
      else delete here.saved.scroll[path];
    },
    { capture: true, passive: true },
  );
  useStore.subscribe((s, prev) => {
    const moved =
      s.activity !== prev.activity || s.markdownPath !== prev.markdownPath || s.viewId !== prev.viewId || s.useCase !== prev.useCase || s.ucTab !== prev.ucTab || s.lens !== prev.lens ||
      s.secPage !== prev.secPage || s.buildPage !== prev.buildPage || s.featureView !== prev.featureView || s.shownFeature !== prev.shownFeature ||
      s.aiMode !== prev.aiMode || s.aiStep !== prev.aiStep || s.sel !== prev.sel || s.source !== prev.source || s.project.name !== prev.project.name;
    // A click often changes several of these one after another; they make one place.
    if (moved && !pending) {
      pending = true;
      queueMicrotask(record);
    }
  });
}

/** Whether a place can still be shown: its diagram, use case or feature may have been deleted since. */
function stillThere(p: Place): boolean {
  const s = useStore.getState();
  if (!s.project.views.some((v) => v.id === p.viewId)) return false;
  if (p.useCase && !elementById(s.project, p.useCase)) return false;
  if (p.activity === "features" && p.featureView === "editor" && p.sel && !s.project.features.some((f) => f.id === p.sel) && !scenarioById(s.project, p.sel)) return false;
  return true;
}

function target(step: -1 | 1): number {
  for (let i = at + step; i >= 0 && i < list.length; i += step) if (stillThere(list[i])) return i;
  return -1;
}

/** Go back (-1) or forward (1) to the nearest place that is still there. */
export function go(step: -1 | 1) {
  if (pending) record();
  const i = target(step);
  if (i < 0) return;
  const p = list[i];
  const s = useStore.getState();
  at = i;
  going = true;
  arrival = { index: i, saved: p.saved, nonce: (arrival?.nonce ?? 0) + 1 };
  const sel = p.sel && (elementById(s.project, p.sel) || s.project.features.some((f) => f.id === p.sel) || scenarioById(s.project, p.sel) || s.project.relations.some((r) => r.id === p.sel)) ? p.sel : null;
  const view = s.project.views.find((v) => v.id === p.viewId);
  useStore.setState({
    activity: p.activity, markdownPath: p.markdownPath, viewId: p.viewId, useCase: p.useCase, ucTab: p.ucTab, lens: p.lens, secPage: p.secPage, secFocus: null,
    buildPage: p.buildPage, featureView: p.featureView, shownFeature: p.shownFeature, aiMode: p.aiMode, aiStep: p.aiStep, overviewFrom: p.overviewFrom,
    sel, selection: sel && view?.items.some((it) => it.id === sel) ? [sel] : [], sidebarOpen: true, featureEdit: null, featureEditFrom: null,
  });
  restoreScroll(p.saved.scroll);
  // Nothing changed on screen (the same place twice): nothing will call record.
  queueMicrotask(() => {
    if (going && !pending) {
      going = false;
      changed();
    }
  });
}

const SECTIONS: Record<Activity, string> = {
  explorer: "Explorer", search: "Search", overview: "Overview", features: "Features", security: "Security", build: "Build", ai: "AI", markdown: "Markdown", settings: "Settings",
};
const SEC_PAGES: Record<SecPage, string> = {
  checks: "Checks", zones: "Trust zones", access: "Who can do what", signin: "Sign-in", data: "Sensitive data", keys: "Keys and secrets", threats: "Threats", checklist: "Checklist",
};

/** A place in a few words, for the buttons' tooltips: "Explorer: inside App server", "Security: Who can do what". */
export function placeLabel(p: Place): string {
  const s = useStore.getState();
  const view = s.project.views.find((v) => v.id === p.viewId);
  const owner = view?.owner ? elementById(s.project, view.owner) : undefined;
  const where = owner ? `inside ${owner.name}` : (view?.name ?? "the diagram");
  const name = (id: string | null) => (id ? (elementById(s.project, id)?.name ?? s.project.features.find((f) => f.id === id)?.name ?? scenarioById(s.project, id)?.name ?? id) : "");
  switch (p.activity) {
    case 'settings':
      return 'Settings';
    case "markdown":
      return p.markdownPath ? `Markdown: ${p.markdownPath}` : "Markdown";
    case "security":
      return `Security: ${SEC_PAGES[p.secPage]}`;
    case "build":
      return `Build: ${{ progress: "Progress", diagram: "On the diagram", review: "Added while building" }[p.buildPage]}`;
    case "ai":
      return `AI: ${(p.aiMode === "agent" ? ["Connect folder", "Choose task", "See updates"] : ["Request", "Send to AI", "Review answer"])[p.aiStep - 1]}`;
    case "overview":
      return "Overview";
    case "features":
      if (p.featureView === "board") return "Features: the board";
      if (p.featureView === "editor") return p.sel ? `Features: ${name(p.sel)}` : "Features";
      return `Features: ${name(p.shownFeature) || "a feature"} on the diagram`;
    default: {
      const tab = p.lens === "api" ? ", API" : p.lens === "sequence" ? ", sequence" : "";
      return p.useCase ? `${SECTIONS[p.activity]}: use case ${name(p.useCase)}` : `${SECTIONS[p.activity]}: ${where}${tab}`;
    }
  }
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Where Back and Forward go now, for the buttons. */
export function useHistoryNav(): { back: Place | null; forward: Place | null } {
  useSyncExternalStore(subscribe, () => version);
  // A place deleted since is skipped, so the buttons look again when the project changes.
  useStore((s) => s.project);
  const b = target(-1);
  const f = target(1);
  return { back: b >= 0 ? list[b] : null, forward: f >= 0 ? list[f] : null };
}
