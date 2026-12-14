import { ReactFlowProvider } from "@xyflow/react";
import { lazy, Suspense, useEffect, useState } from "react";
import { panelLayout } from "./model/panels";
import { ProjectDialog } from "./components/projects/ProjectDialog";
import { FolderChanges } from "./components/projects/FolderChanges";
import { FolderConnectionWarning, StorageWarning } from "./components/projects/StorageWarning";
import { useWindowSave } from "./storage/windowState";
import { reconnectAtStart, useSave } from "./storage/projects";
import { ActivityBar } from "./components/ActivityBar";
const MarkdownMain = lazy(() => import('./components/markdown/MarkdownWorkspace').then(m => ({ default: m.MarkdownMain })));
const MarkdownSidebar = lazy(() => import('./components/markdown/MarkdownWorkspace').then(m => ({ default: m.MarkdownSidebar })));
const SettingsPage = lazy(() => import('./components/SettingsPage').then(m => ({ default: m.SettingsPage })));
import { AiMain } from './components/ai/AiMain';
import { AiSidebar } from "./components/ai/AiSidebar";
import { BuildMain, BuildSidebar } from './components/build/Build';
import { CommandPalette } from "./components/CommandPalette";
const DocView = lazy(() => import('./components/DocView').then(m => ({ default: m.DocView })));
import { StartScreen } from "./components/StartScreen";
import { Canvas } from "./components/Canvas";
import { ConfirmDelete } from "./components/ConfirmDelete";
import { FeaturesMain } from "./components/features/FeatureEditor";
import { FeaturesSidebar } from "./components/features/FeaturesSidebar";
import { ShownFeatureBar } from "./components/features/ShownFeatureBar";
import { FileTree } from "./components/FileTree";
import { OverviewBar, OverviewSidebar } from "./components/overview/Overview";
import { ACTIVITY_BAR, PaneResizer } from "./components/PaneResizer";
import { RightPanel } from "./components/right/RightPanel";
import { SearchPanel } from "./components/SearchPanel";
import { SecurityMain, SecuritySidebar } from './components/security/Security';
import { Shortcuts, ShortcutsDialog } from "./components/Shortcuts";
import { ThemeSync } from "./components/Theme";
import { Toast } from "./components/Toast";
import { DbBar, DbView } from "./components/inside/ErdView";
import { LayerBar, LayerView } from "./components/inside/LayerView";
import { UseCaseBar, UseCaseView } from "./components/inside/UseCasePage";
import { ApiBar, ApiView } from "./components/lenses/ApiLens";
import { SequenceBar, SequenceView } from "./components/lenses/SequenceLens";
import { Crumbs, Toolbar } from "./components/Toolbar";
import { TopBar } from "./components/TopBar";
import { insideKind } from "./model/layers";
import { elementById } from "./model/paths";
import { currentView, featureOnDiagram, lensOf, showsDiagram, useStore } from "./store/useStore";

export default function App() {
  // Get the open project's folder back, or show that it waits for the user's OK.
  useEffect(reconnectAtStart, []);
  const activity = useStore((s) => s.activity);
  const settings = activity === 'settings';
  const documentOpen = useStore(s => s.docOpen || !!s.fileDoc);
  const viewOnly = useStore((s) => s.viewOnly);
  const storageError = useWindowSave((s) => s.error);
  const hasFolder = useStore((s) => !!s.source);
  const folderWarning = useSave((s) => s.state === "error" || s.state === "reconnect" || (s.state === "saved" && !!s.warning));
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const left = useStore((s) => s.leftWidth);
  const right = useStore((s) => s.rightWidth);
  const rightOpen = useStore((s) => s.rightOpen);
  // Architecture is the drawn diagram; the other tabs are built from the plan.
  const lens = useStore(lensOf);
  const useCase = useStore((s) => s.useCase);
  const featureEdit = useStore((s) => s.featureEdit);
  const innerLayout = useStore((s) => s.innerLayout);
  const ownerType = useStore((s) => {
    const v = currentView(s);
    return v.owner ? elementById(s.project, v.owner)?.type : undefined;
  });
  // Inside a service: its layers; inside a database: its ER diagram; picking a feature's steps needs the drawn diagram.
  // A database is always its ER diagram; a service or an app is its layers, or its drawn canvas when chosen.
  const kind = ownerType ? insideKind(ownerType) : "canvas";
  const inside = lens === "architecture" && !featureEdit && (kind === "erd" || innerLayout === "auto") ? kind : "canvas";
  // The Overview is the system diagram at a glance, whatever tab or page Explorer had open.
  const overview = activity === "overview";
  const [bar, body] = overview
    ? [<OverviewBar />, <Canvas overview />]
    : useCase
    ? [<UseCaseBar />, <UseCaseView />]
    : lens === "sequence"
      ? [<SequenceBar />, <SequenceView />]
      : lens === "api"
        ? [<ApiBar />, <ApiView />]
        : inside === "layers"
          ? [<LayerBar />, <LayerView />]
          : inside === "erd"
            ? [<DbBar />, <DbView />]
            : [<Toolbar />, <Canvas />];
  // Explorer and Search work on the diagram, with the file view on the right. Features, Security and AI have pages of
  // their own; Features shows the diagram too while one of its features is lit there, and Security on its zones page.
  const diagram = useStore(showsDiagram);
  const shown = useStore(featureOnDiagram);
  const Side = { explorer: FileTree, search: SearchPanel, overview: OverviewSidebar, features: FeaturesSidebar, security: SecuritySidebar, build: BuildSidebar, ai: AiSidebar, markdown: MarkdownSidebar, settings: null }[activity];
  const fileView = diagram && rightOpen;
  const [windowWidth, setWindowWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    const resize = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const markdownDrawer = activity === "markdown" && windowWidth < 720;
  const sizes = panelLayout(windowWidth, sidebarOpen && !markdownDrawer && !settings ? left : 0, fileView ? right : 0);
  const sideW = sizes.left;
  const rightW = sizes.overlay ? 0 : sizes.right;

  return (
    <ReactFlowProvider>
      <ThemeSync />
      <Shortcuts />
      <div className={`app${viewOnly ? " view-only" : ""}${storageError || (hasFolder && folderWarning) ? " has-storage-warning" : ""}`}>
        <TopBar />
        {(storageError || (hasFolder && folderWarning)) && <div className="save-notices"><StorageWarning /><FolderConnectionWarning /></div>}
        <div className={`panes${sizes.overlay ? " details-drawer" : ""}${markdownDrawer ? " markdown-drawer" : ""}`} style={{ gridTemplateColumns: `${ACTIVITY_BAR}px ${sideW}px minmax(0, 1fr) ${rightW}px`, "--details-width": `${sizes.right}px` } as React.CSSProperties}>
          <ActivityBar />
          {sidebarOpen && !markdownDrawer && !settings && <PaneResizer side="left" width={sideW} offset={ACTIVITY_BAR} other={rightW} />}
          {fileView && !sizes.overlay && <PaneResizer side="right" width={rightW} other={sideW} />}
          {sidebarOpen && Side && <Suspense fallback={<aside className="pane-left" role="status">Loading…</aside>}><Side /></Suspense>}
          {markdownDrawer && sidebarOpen && <button type="button" className="mw-drawer-backdrop" aria-label="Close Markdown files" onClick={() => useStore.setState({ sidebarOpen: false })} />}
          <main className={`center${shown ? " with-feature" : ""}${overview ? " is-overview" : ""}`}>
            <Suspense fallback={<p role="status">Loading workspace…</p>}>
            {diagram ? (
              <>
                {shown && <ShownFeatureBar />}
                {bar}
                {!overview && <Crumbs />}
                <div className="flow-area">
                  {body}
                  {!overview && body.type === Canvas && <StartScreen />}
                  <Toast />
                </div>
              </>
            ) : settings ? (
              <SettingsPage />
            ) : activity === "markdown" ? (
              <MarkdownMain />
            ) : activity === "ai" ? (
              <AiMain />
            ) : activity === "security" ? (
              <SecurityMain />
            ) : activity === "build" ? (
              <BuildMain />
            ) : (
              <FeaturesMain />
            )}
            </Suspense>
          </main>
          {fileView && <RightPanel />}
        </div>
      </div>
      <ShortcutsDialog />
      <CommandPalette />
      {documentOpen && <Suspense fallback={<p role="status">Loading document…</p>}><DocView /></Suspense>}
      <ProjectDialog />
      <FolderChanges />
      <ConfirmDelete />
    </ReactFlowProvider>
  );
}
