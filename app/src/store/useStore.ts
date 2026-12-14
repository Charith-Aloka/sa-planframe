import { create } from "zustand";
import { validateWindowSnapshot } from "../storage/recoveryValidation";
import { persist } from "zustand/middleware";
import { lazyStorage } from "../storage/windowState";
import { ASYNC_KINDS, DEFAULT_QUICK, TYPES, defaultKind, fitFields, plural } from "../model/catalog";
import { fieldsHere } from "../model/fields";
import { foldersForSelection } from "../model/explorer";
import { growBoundary, pushOutside, removeElements, sizeOf } from "../model/edits";
import { layersOf } from "../model/layers";
import { arrangeInner, arrangeSystem, keepPartsInside, placePart, reflowAfter, reflowLayers } from "../model/layout";
import type { PlanFiles } from "../model/files";
import type { MarkdownDraft } from "../model/markdownWorkspace";
import { elementById, nextId, slugify, uniqueSlug } from "../model/paths";
import { findFrame, frameMembers, homeViewId, innerViewOf, nameOf, relationViewId, type Rect } from "../model/queries";
import { apiSplit } from "../model/clients";
import { defaultAsk, type AiAsk } from "../model/aiPrompt";
import { elementContent, featureContent, relationContent, scenarioContent } from "../model/content";
import {
  cardSize, columnRows, erdLayout, isDataStore, maintainTableLinks, makeRules, nextCardSpot, ruleSet, singular, tableLinks, tablesOf, toggleRule, withColumns, type ColumnRow, type Table,
} from "../model/data";
import { sampleProject } from "../model/sample";
import { isFeatureOrScenario, scenarioById, scenariosOf } from "../model/scenarios";
import { nextPhaseId, phaseLabel, phasesOf } from "../model/phases";
import { ensureSecurity, pruneSecurity, withMark, type SecPage } from "../model/security";
import type { DataMark } from "../model/securityLists";
import type {
  BuildStatus, Criterion, ElementType, Feature, FeatureStatus, FlowStep, Frame, Phase, PlanElement, Project, ProjectInfo, Relation, Scenario, Security, ThreatModelDoc,
  View, ViewItem, Zone,
} from "../model/types";

/** The Threats page: the threat model drawn (design), the threats listed (analysis), or the report. */
export type ThreatView = "diagram" | "list" | "report";
import type { AgentJob } from "../model/agent";
import { isBuildable } from "../model/build";

export type Tab = "file" | "context";
/** The Context tab as a page to read, or as the Markdown it copies. */
export type CtxView = "read" | "source";
/** Light or dark: as Windows is set (system), or always one of them. */
export type ThemeChoice = "system" | "light" | "dark";
export type Scope = "selection" | "system";
export type Tool = "hand" | "select";
export type Activity = "explorer" | "search" | "overview" | "features" | "security" | "build" | "ai" | "markdown" | "settings";
/** The pages of the Build section. */
export type BuildPage = "progress" | "diagram" | "review";
/** How AI is used in the AI section: a chat (any AI) that gets the project as a zip, or a coding agent in the project's folder. */
export type AiMode = "chat" | "agent";
/** What the coding agent is asked for, in the AI section. */
export type AgentAsk = { job: AgentJob; target: string | null; text: string; folder?: string };
export type { SecPage } from "../model/security";
/** Sections that show the diagram in the middle; the others have a page of their own. */
export const onDiagram = (a: Activity) => a === "explorer" || a === "search" || a === "overview";
/** Sections that look at the whole system: opening one shows the system diagram, and Explorer gets its own view back after. */
const systemWide = (a: Activity) => a === "overview" || a === "security" || a === "build";
/** Where working on the diagram goes on: Explorer or Search as they are; from the Overview or a page, Explorer. */
const workHere = (a: Activity): Activity => (a === "explorer" || a === "search" ? a : "explorer");
type FeatureShown = Pick<UiState, "project" | "activity" | "featureView" | "shownFeature">;
/** The Features section is showing one of its features on the diagram, next to the list of features. */
export const featureOnDiagram = (s: FeatureShown) =>
  s.activity === "features" && s.featureView === "diagram" && isFeatureOrScenario(s.project, s.shownFeature);
/** The diagram is in the middle: in Explorer and Search, and in Features while it shows a feature there. */
export const showsDiagram = (s: FeatureShown) => onDiagram(s.activity) || featureOnDiagram(s);
/** What the diagram lights up: in the Features section always its feature, whatever else is clicked; elsewhere the selection. */
export const focusOf = (s: FeatureShown & Pick<UiState, "sel">) => (featureOnDiagram(s) ? s.shownFeature : s.sel);
/**
 * Which tabs above the diagram a section offers. A feature's Sequence belongs with the features, so it is in the
 * Features section only; the API contracts belong with the parts, so they are in Explorer and Search only.
 */
export const lensHere = (lens: Lens, inFeatures: boolean) => lens === "architecture" || (lens === "sequence") === inFeatures;
/** The tab showing: the one last chosen, or Architecture where the section does not offer that one. */
export const lensOf = (s: FeatureShown & Pick<UiState, "lens">): Lens => (lensHere(s.lens, featureOnDiagram(s)) ? s.lens : "architecture");
/**
 * What is selected when nothing is clicked: the Features section's feature, else the use case whose page is
 * open, else the symbol whose inside is shown.
 */
export const restingSel = (s: FeatureShown & Pick<UiState, "viewId" | "useCase">) =>
  featureOnDiagram(s) ? s.shownFeature : (s.useCase ?? currentView(s).owner ?? null);
/** What the user asks the AI for in the AI section. */
export type { AiAsk } from "../model/aiPrompt";
/** A zip (or files) from the AI, loaded in the AI section and waiting for review. */
/** Files from an AI to review: a zip or files dropped in, or an answer pasted from a chat (`pasted`: only the files it
 * changed, so the rest of the project is not "missing"), with the files it says to delete. */
export type AiImport = { fileName: string; files: PlanFiles; pasted?: boolean; deletes?: string[]; at?: number; fromFolder?: boolean };
/**
 * Ways to look at the current view, shown as tabs above it. Only Architecture is drawn by hand; the others are
 * built from the plan. Data (ER diagram), Security, Events and State come later and slot in the same way.
 */
export type Lens = "architecture" | "sequence" | "api";
/** A question before something is lost. `confirm` names the button (Delete by default); `note` replaces the undo hint. */
/**
 * A question before something is deleted or changed in a way that is hard to see back: what goes, and the button that
 * does it. `safe` is for a change that deletes nothing, such as Arrange: its button is not red.
 */
export type PendingDelete = {
  title: string; intro: string; details: string[]; run: () => void; confirm?: string; note?: string; icon?: string; safe?: boolean;
};
/** The folder the open project is saved in: its entry in the list of projects, and the folder's name. */
export type ProjectSource = { id: string; folder: string };

/** Side panel widths in pixels: starting width and the range a drag can reach. */
export const PANEL_DEFAULTS = { left: 248, right: 380 };
export const PANEL_LIMITS = { left: [180, 520], right: [280, 720] } as const;

/** Copied symbols, their positions and the lines between them. */
type Clip = { elements: PlanElement[]; items: ViewItem[]; relations: Relation[]; views: View[]; roots: string[]; cut?: boolean };

/** One undo step: the project and what was selected at that moment. */
type Snapshot = { project: Project; viewId: string; sel: string | null; selection: string[] };

type UiState = {
  project: Project;
  /** Where the project is saved as files. Null for the sample, or a project not saved to a folder yet. */
  source: ProjectSource | null;
  /** Last valid folder version, for manual editing and folder synchronization across restarts. */
  folderSnapshot: { id: string; project: Project } | null;
  /** The project has changes its folder does not have yet (for instance while the folder waits to be reconnected). */
  dirty: boolean;
  /** The New project dialog (or the same dialog for a plan of existing code), or the dialog saving the open project to a folder. */
  projectDialog: "new" | "code" | "save" | "samples" | null;
  /** View only: look around, open and select, but nothing in the project can change. */
  viewOnly: boolean;
  /** A table just made in the ER diagram, whose name field takes the cursor. */
  tableFocus: string | null;
  viewId: string;
  /** The one element, feature, relation or group shown in the file view. */
  sel: string | null;
  /** Symbols selected on the canvas; several with Ctrl+click, Shift+drag or Ctrl+A. */
  selection: string[];
  tab: Tab;
  ctxView: CtxView;
  scope: Scope;
  query: string;
  /** Open folders in the file tree: top-level names and "inner:<owner id>". */
  openFolders: string[];
  toast: { id: number; text: string; undo?: boolean } | null;
  /** Bumped to move keyboard focus to the name field (new symbol, F2). */
  nameFocus: number;
  /** Symbols added most recently, newest first; the toolbar's Recent section. */
  recent: ElementType[];
  /** Symbols the user keeps on the toolbar, in the order they were pinned. */
  pinned: ElementType[];
  libraryOpen: boolean;
  shortcutsOpen: boolean;
  /** Mouse tool: the hand drags the canvas around, select draws a selection box. */
  tool: Tool;
  /** A delete waiting for the user to confirm, because what it removes has content. */
  pendingDelete: PendingDelete | null;
  /** Feature whose symbols (or, inside a service, steps) are being picked on the canvas. */
  featureEdit: string | null;
  /** Which section of the activity bar is open. Explorer and Search show the diagram; Features and AI have pages of their own. */
  activity: Activity;
  /** Markdown drafts survive section changes and restarts until explicitly saved or discarded. */
  markdownPath: string | null;
  markdownDrafts: Record<string, MarkdownDraft>;
  markdownMode: "read" | "edit";
  /** The side panel next to the activity bar can be hidden, as in VS Code. */
  sidebarOpen: boolean;
  /** In the Features section: one feature in the editor, all of them on the board, or one on the diagram. */
  featureView: "editor" | "board" | "diagram";
  featureQuery: string;
  /** The feature the Features section shows on the diagram. It stays lit whatever is clicked there. */
  shownFeature: string | null;
  /** Picking a feature's symbols on the diagram was started from the Features editor, so Done goes back there. */
  featureEditFrom: "features" | null;
  /** The view Explorer was on before the Overview or Security showed the system view; it comes back on leaving them. */
  overviewFrom: string | null;
  /** The page open in the Security section, and the item on it to bring into view (an endpoint, a role, a key). */
  secPage: SecPage;
  secFocus: string | null;
  /** Light or dark, chosen in the top bar. */
  theme: ThemeChoice;
  /** The page open in the Build section. */
  buildPage: BuildPage;
  /** The file view on the right can be hidden, for room to draw (Ctrl+Alt+B). */
  rightOpen: boolean;
  /** The small map of the diagram in its corner. */
  minimap: boolean;
  /** Explorer lists parts by their names (true) or by their file names. */
  treeNames: boolean;
  /** A symbol's notes in the right panel: one box per section (false) or as one Markdown text (true). */
  notesRaw: boolean;
  /** The Security section's threats: the threat model diagram, the threats as a list, or the report. */
  threatView: ThreatView;
  /** Width of the panel beside the trust zones and the threat model, in pixels. */
  secSideWidth: number;
  /** The Features list: features under their business scenarios, or by status. */
  featureGroup: "scenario" | "status" | "phase";
  /** Boxes snap to a 10 px grid while they are moved. */
  snap: boolean;
  /** Bumped to make the diagram fit what is on it (after Arrange, a template, the first box). */
  fitNonce: number;
  /** The command palette: "actions" (Ctrl+Shift+P) or "parts" (Ctrl+P), or closed. */
  palette: "actions" | "parts" | null;
  /** The architecture document, shown to read, print or save. */
  docOpen: boolean;
  /** A Markdown file of the project's folder open to read (a note, AGENTS.md), by its path in the folder. */
  fileDoc: { path: string; text: string } | null;
  /** Off for people who plan and build without AI: the AI section and the prompts for AI are hidden. */
  aiTools: boolean;
  aiMode: AiMode;
  aiStep: 1 | 2 | 3;
  agentAsk: AgentAsk;
  aiAsk: AiAsk;
  aiImport: AiImport | null;
  aiBaseline: import("../model/aiExchange").AiBaseline | null;
  previousWindowProject: Project | null;
  /** What the last applied import changed, shown until another zip is loaded. */
  aiApplied: string | null;
  lens: Lens;
  /** The feature the Sequence view shows when the selection is not a feature. */
  seqFeature: string | null;
  /**
   * Inside a service or an app the Architecture tab shows its layers, and inside a database its ER diagram
   * ("auto"); "canvas" shows the freely drawn diagram instead.
   */
  innerLayout: "auto" | "canvas";
  /** A use case opened one level below its service: its sequence and the data it touches. */
  useCase: string | null;
  ucTab: "sequence" | "data";
  /** Search text and module filter of the layer view. */
  layerQuery: string;
  layerModule: string | null;
  /** In a backend several apps call, the app whose part of it the layer view shows: its endpoints and what they lead to. */
  layerApp: string | null;
  /** The phase the diagrams show: its parts and the earlier ones as usual, the rest faded. Null shows all. */
  phaseView: string | null;
  /** The features board's columns: by status, or by the phase each feature ships in. */
  boardBy: "status" | "phase";
  /** Text typed in the API view's search box. */
  apiQuery: string;
  /** Widths of the file tree and the file view, in pixels. */
  leftWidth: number;
  rightWidth: number;
  /** Undo and redo stacks. */
  past: Snapshot[];
  future: Snapshot[];
  /** Typing in one field within a moment becomes one undo step instead of one per key. */
  lastEdit: { key: string; at: number };
  clipboard: Clip | null;
  pasteCount: number;
};

type Actions = {
  /** Select something. By default the diagram moves to where it lives; `keepView` stays put (used by the Sequence and API views). */
  select: (id: string | null, keepView?: boolean) => void;
  /** Open the selected object's editable details, including when the panel was hidden. */
  inspect: (id: string | null) => void;
  setSelection: (ids: string[]) => void;
  selectAll: () => void;
  enterView: (viewId: string) => void;
  goUp: () => void;
  setTab: (tab: Tab) => void;
  setCtxView: (view: CtxView) => void;
  setScope: (scope: Scope) => void;
  setQuery: (query: string) => void;
  toggleFolder: (key: string) => void;
  showToast: (text: string) => void;
  setLibraryOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  setTool: (tool: Tool) => void;
  togglePin: (type: ElementType) => void;
  clearRecent: () => void;
  requestRename: () => void;
  undo: () => void;
  redo: () => void;
  /**
   * Add a symbol to the current view and return its id: at a spot, or "auto" to put it in its layer's column inside a
   * service. With `near`, the spot is only where it should go: it lands in the nearest free place there (beside the
   * selected box when one is selected), so new boxes never pile up.
   */
  addElement: (type: ElementType, pos: { x: number; y: number } | "auto", near?: boolean) => string;
  /**
   * Add a symbol on one side of another, joined to it by a line: on the right or below the line goes from it to the new
   * one, on the left or above from the new one to it. One undo step; the new one's name is ready to type.
   */
  quickAdd: (fromId: string, type: ElementType, side: Side, at?: { x: number; y: number }) => string;
  /** Line up the selected boxes on one edge or their middle, or space them evenly. One undo step. */
  alignSelection: (how: "left" | "center" | "right" | "top" | "middle" | "bottom" | "spread-x" | "spread-y") => void;
  /** Fill an empty project with a starting architecture. One undo step. */
  applyTemplate: (project: Project) => void;
  setRightOpen: (open: boolean) => void;
  /** Hide both side panels for room to draw, or bring them back. */
  toggleFocusMode: () => void;
  setMinimap: (on: boolean) => void;
  setTreeNames: (on: boolean) => void;
  setNotesRaw: (on: boolean) => void;
  setThreatView: (view: ThreatView) => void;
  setSecSideWidth: (width: number) => void;
  /**
   * Keep the threat model diagram as drawn: one undo step (or one for a drag going on, with `key`). With `zone`, a part
   * dropped into a trust zone's boundary moves to that zone in the plan in the same step.
   */
  saveThreatModel: (doc: ThreatModelDoc, opts?: { zone?: { id: string; zone: Zone }; toast?: string; key?: string }) => void;
  setFeatureGroup: (group: "scenario" | "status" | "phase") => void;
  setSnap: (on: boolean) => void;
  fitDiagram: () => void;
  setPalette: (palette: "actions" | "parts" | null) => void;
  setDocOpen: (open: boolean) => void;
  openFileDoc: (doc: { path: string; text: string } | null) => void;
  /**
   * Put a UI component on a screen, or inside another component: an existing one, or a new one made next to it
   * (then selected, name ready to type). One undo step. Returns the component's id.
   */
  addToScreen: (hostId: string, componentId?: string) => string;
  /** Take a component off a screen or component. The component itself stays. */
  takeOffScreen: (hostId: string, componentId: string) => void;
  /** A new table in a database, named new_table with an id primary key, its name ready to type in the ER diagram. */
  addTable: (dbId: string) => string;
  /** Rewrite a table's columns: its "## Fields" table, the rest of its notes kept. */
  setColumns: (entityId: string, cols: ColumnRow[]) => void;
  clearTableFocus: () => void;
  /** Keep where the tables stand on a database's ER diagram: every table shown, so the layout seen is the one kept. */
  moveTables: (viewId: string, positions: { id: string; x: number; y: number }[]) => void;
  /** Lay a database's tables out again in columns by how they link. One undo step. */
  arrangeTables: (viewId: string) => void;
  /**
   * Change a foreign key (column `column` of table `entityId`): one-to-one or one-to-many, optional or not, or no
   * link at all. Written as the column's rules: unique, nullable, and "no fk" for a column linked only by its name.
   */
  setLink: (entityId: string, column: string, change: { one?: boolean; optional?: boolean; unlink?: boolean }) => void;
  /** Make a foreign key many-to-many: a join table with a key to each table takes the place of the column. One undo step. */
  makeJoinTable: (entityId: string, column: string) => void;
  /**
   * Turn a link around: the table pointed at gets the key instead, pointing back (comments.ticket_id becomes
   * tickets.comment_id), so one of this table's rows has many of the other's. One undo step.
   */
  reverseLink: (entityId: string, column: string) => void;
  askConvertLink: (entityId: string, column: string, kind: "1n" | "nn") => void;
  /** Lay the drawn inside of the current symbol out again, by layer. */
  arrangeView: () => void;
  /** `alone`: its own undo step, not merged with the typing just before it (a section added or removed). */
  updateElement: (id: string, patch: Partial<Pick<PlanElement, "name" | "sub" | "body">>, alone?: boolean) => void;
  setProp: (id: string, index: number, key: string, value: string) => void;
  addProp: (id: string) => void;
  /** Write a field at this place in the list: one of the type's fields the file left out, given a value. */
  insertProp: (id: string, at: number, key: string, value: string) => void;
  removeProp: (id: string, index: number) => void;
  /** Save where symbols were dropped without changing their explicit group membership. */
  dropItems: (viewId: string, drops: { id: string; x: number; y: number }[]) => void;
  nudge: (dx: number, dy: number) => void;
  /** Shrink or grow a group box or inner-view outline to wrap what is inside it. */
  fitFrame: (frameId: string) => void;
  /** New size from the resize handles. Resizing an inner-view outline moves what sits outside it along. */
  resizeFrame: (frameId: string, rect: Rect) => void;
  addGroup: (pos: { x: number; y: number }) => void;
  /** Explicitly add every symbol fully inside this box, transferring it from any other group. */
  groupContents: (frameId: string) => void;
  /** Clear membership without moving or deleting the box or its symbols. */
  clearGroup: (frameId: string) => void;
  groupSelection: () => void;
  updateFrame: (frameId: string, patch: Partial<Pick<Frame, "label" | "x" | "y" | "w" | "h">>) => void;
  moveGroup: (viewId: string, frameId: string, pos: { x: number; y: number }, members: { id: string; x: number; y: number }[]) => void;
  removeFromGroup: (frameId: string, elementId: string) => void;
  deleteGroup: (frameId: string) => void;
  removeFromView: (id: string) => void;
  showOnView: (id: string) => void;
  deleteElement: (id: string) => void;
  /** Delete key: selected symbols (references only leave this view), or the selected line, box or feature. */
  deleteSelection: () => void;
  /** Delete key and delete buttons: delete at once if nothing would be lost, otherwise ask first. */
  askDelete: () => void;
  askDeleteElement: (id: string) => void;
  askDeleteFeature: (id: string) => void;
  askDeleteScenario: (id: string) => void;
  askDeleteRelation: (id: string) => void;
  /** A group box: asks first when edited, populated or previously saved without change tracking. Its symbols stay. */
  askDeleteGroup: (frameId: string) => void;
  /** Asks first when `details` lists what would go; with nothing listed it runs at once. */
  askFirst: (pending: PendingDelete) => void;
  /** Arrange asks first: it moves every symbol on the diagram. */
  askArrange: () => void;
  confirmDelete: () => void;
  cancelDelete: () => void;
  copySelection: () => void;
  cutSelection: () => void;
  paste: () => void;
  duplicateSelection: () => void;
  createInnerView: (ownerId: string) => void;
  addRelation: (from: string, to: string) => void;
  updateRelation: (id: string, patch: Partial<Pick<Relation, "kind" | "note" | "async" | "auth">>) => void;
  deleteRelation: (id: string) => void;
  /** A new feature; given a scenario, it is added to the end of that scenario. */
  addFeature: (status?: FeatureStatus, scenario?: string, phase?: string) => void;
  /** A new business scenario, opened in the Features editor, holding these features when given. */
  addScenario: (features?: string[]) => void;
  updateScenario: (id: string, patch: Partial<Pick<Scenario, "name" | "goal">>) => void;
  deleteScenario: (id: string) => void;
  /** Add a feature to a scenario, at the end or before the given place. */
  addToScenario: (scenarioId: string, featureId: string, at?: number) => void;
  removeFromScenario: (scenarioId: string, featureId: string) => void;
  moveInScenario: (scenarioId: string, index: number, by: -1 | 1) => void;
  setOutcome: (scenarioId: string, index: number, patch: Partial<Criterion>) => void;
  addOutcome: (scenarioId: string) => void;
  removeOutcome: (scenarioId: string, index: number) => void;
  /** New feature that goes through the selected symbols. */
  createFeatureFromSelection: () => void;
  addSelectionToFeature: (featureId: string) => void;
  setFeatureEdit: (featureId: string | null, from?: "features") => void;
  /** Clicking the open section again hides the side panel, as in VS Code. */
  setActivity: (activity: Activity) => void;
  toggleSidebar: () => void;
  setFeatureView: (view: "editor" | "board") => void;
  setFeatureQuery: (query: string) => void;
  /** Open a feature, or a business scenario, in the Features editor. */
  openFeature: (featureId: string) => void;
  /** Go to the system diagram with the feature's path lit up: from the Features section right there, elsewhere in Explorer. */
  /** Open the diagram on the system view with this feature selected, in the Architecture view or another one. */
  showFeatureOnDiagram: (featureId: string, lens?: Lens) => void;
  setLens: (lens: Lens) => void;
  setSeqFeature: (featureId: string | null) => void;
  setApiQuery: (text: string) => void;
  setInnerLayout: (layout: "auto" | "canvas") => void;
  openUseCase: (id: string) => void;
  closeUseCase: () => void;
  setUcTab: (tab: "sequence" | "data") => void;
  setLayerQuery: (text: string) => void;
  setLayerModule: (module: string | null) => void;
  setLayerApp: (app: string | null) => void;
  /** Set a use case's flow. Steps between two symbols with no line between them add that line. */
  setFlow: (id: string, flow: FlowStep[]) => void;
  addStep: (featureId: string, owner: string) => void;
  /** Which line inside the service a step follows; null clears it. */
  setStepLine: (featureId: string, owner: string, index: number, relationId: string | null) => void;
  setStepEndpoints: (featureId: string, owner: string, index: number, patch: { from?: string; to?: string }) => void;
  setPanelWidth: (side: "left" | "right", width: number) => void;
  /** Inside a service: add the clicked line as the feature's next step, or take it out again. */
  toggleStep: (featureId: string, owner: string, relationId: string) => void;
  updateStep: (featureId: string, owner: string, index: number, text: string) => void;
  moveStep: (featureId: string, owner: string, index: number, by: -1 | 1) => void;
  removeStep: (featureId: string, owner: string, index: number) => void;
  updateFeature: (id: string, patch: Partial<Pick<Feature, "name" | "status" | "priority" | "story" | "phase">>) => void;
  /** A new phase after the last, its name ready to type. Returns its id. */
  addPhase: (featureId?: string) => string;
  updatePhase: (id: string, patch: Partial<Omit<Phase, "id">>) => void;
  /** Move a phase one place earlier (-1) or later (1). */
  movePhase: (id: string, by: -1 | 1) => void;
  /** Remove a phase; its features are then in no phase. */
  deletePhase: (id: string) => void;
  /** Put every feature of a business scenario in one phase, or in none. */
  setScenarioPhase: (scenarioId: string, phase: string | null) => void;
  setPhaseView: (phase: string | null) => void;
  setBoardBy: (by: "status" | "phase") => void;
  deleteFeature: (id: string) => void;
  setCriterion: (id: string, index: number, patch: Partial<Criterion>) => void;
  addCriterion: (id: string) => void;
  removeCriterion: (id: string, index: number) => void;
  toggleTouch: (featureId: string, elementId: string) => void;
  moveTouch: (featureId: string, index: number, by: -1 | 1) => void;
  resetSample: () => void;
  /** Switch to another project: a new one, one opened from its folder, or the sample. Undo starts afresh. */
  loadProject: (project: Project, source: ProjectSource | null) => void;
  setProjectDialog: (dialog: "new" | "code" | "save" | "samples" | null) => void;
  setViewOnly: (on: boolean) => void;
  /** Change the project's name or what it says about itself. */
  updateProjectInfo: (patch: Partial<ProjectInfo> & { name?: string }) => void;
  setAiAsk: (patch: Partial<AiAsk>) => void;
  setAiImport: (imp: AiImport | null) => void;
  /** Replace the project with an imported one, as one undo step. */
  applyImport: (project: Project, summary: string) => void;
  applyFolderProject: (project: Project) => void;
  /** Open a page of the Security section, bringing one item on it into view. */
  setSecPage: (page: SecPage, focus?: string | null) => void;
  setTheme: (theme: ThemeChoice) => void;
  /**
   * Mark parts planned, being built or built, as one undo step. Marking a part done marks the parts inside it done too
   * when `inside` is set.
   */
  setBuild: (ids: string[], status: BuildStatus, inside?: boolean) => void;
  /** Where a part is in the code. */
  setCode: (id: string, code: string) => void;
  /** Keep parts and features added while building in the plan: they are planned parts from now on. */
  keepInPlan: (ids: string[]) => void;
  setBuildPage: (page: BuildPage) => void;
  setAiTools: (on: boolean) => void;
  setAiMode: (mode: AiMode) => void;
  setAgentAsk: (patch: Partial<AgentAsk>) => void;
  /**
   * Change the security plan (keys, threats, checklist, accepted findings) as one undo step. Edits with the same
   * key close together share a step, as typing does elsewhere. `note` is said in a toast with Undo.
   */
  editSecurity: (change: (sec: Security, p: Project) => void, key?: string, note?: string) => void;
  /** Set a field of a symbol by its name: change it, add it when missing, or take it out when `value` is empty and `drop` is set. */
  setField: (id: string, key: string, value: string, drop?: boolean) => void;
  /** Set a field on several symbols at once (who may call a whole service's endpoints): one undo step. */
  setFields: (changes: { id: string; key: string; value: string }[]) => void;
  /** Mark a table's column as personal, secret or payment data, or encrypted, in its rules. */
  setColumnMark: (entityId: string, column: string, mark: DataMark, on: boolean) => void;
  /** Leave for Explorer with this symbol or line selected where it is drawn. */
  showInExplorer: (id: string) => void;
  /** Go to the Security section, on this page, with this item brought into view: where security is changed. */
  openSecurity: (page: SecPage, focus?: string | null) => void;
  /**
   * Add a firewall in front of the way in (with a line to it), a secrets vault, or an identity provider to the system
   * diagram, next to what it belongs with. One undo step. Returns its id.
   */
  addSecurityPart: (type: "waf" | "secrets" | "identity", near?: string) => string;
  /** Make a table listed only in a database's notes a table of its own, with its columns, so they can be marked. */
  makeTable: (dbId: string, name: string, columns: string[]) => void;
};

export type Store = UiState & Actions;

/** False in View only mode: controls that change the project hide or turn read-only. */
export const useEditing = () => useStore((s) => !s.viewOnly);

export const currentView = (s: Pick<UiState, "project" | "viewId">): View =>
  s.project.views.find((v) => v.id === s.viewId) ?? s.project.views[0];

/** A new element named "New <type>", placed on view `v`: at a spot, or "auto" for its layer's column. Returns its id. */
function createElement(p: Project, type: ElementType, parent: string | undefined, v: View | undefined, pos: { x: number; y: number } | "auto", named?: string): string {
  const t = TYPES[type];
  const id = nextId(t.prefix, p.elements.map((e) => e.id));
  const name = named ?? `New ${t.label.toLowerCase()}`;
  const dir = parent ? `${t.folder}/` : "";
  const slug = uniqueSlug(dir + slugify(name), siblingSlugs(p, { type, parent }));
  // Its fields are the ones a symbol of its type has where it goes, all empty.
  const fields = fieldsHere(p, { type, parent });
  p.elements.push({ id, type, name, slug, props: fields.map((k) => [k, ""]), body: t.template.body, ...(parent ? { parent } : {}) });
  if (!v) return id;
  if (pos === "auto") placePart(p, v, id);
  else v.items.push({ id, x: Math.round(pos.x), y: Math.round(pos.y) });
  growBoundary(p, v, [id]);
  reflowLayers(p, v);
  return id;
}

export type Side = "left" | "right" | "above" | "below";

/** Every box and group box on a view, as rectangles. */
function boxesOn(p: Project, v: View) {
  return [
    ...v.items.flatMap((i) => {
      const el = elementById(p, i.id);
      return el ? [{ id: i.id, x: i.x, y: i.y, ...sizeOf(el.type) }] : [];
    }),
    ...v.frames.filter((f) => f.tone === "group").map((f) => ({ id: f.id, x: f.x, y: f.y, w: f.w, h: f.h })),
  ];
}

/** The free place nearest to `pref` for a box of this type, clear of every box and group box, on a 10 px grid. */
function spotNear(p: Project, v: View, type: ElementType, pref: { x: number; y: number }): { x: number; y: number } {
  const size = sizeOf(type);
  const boxes = boxesOn(p, v);
  const clear = (x: number, y: number) => !boxes.some((b) => x < b.x + b.w + 24 && x + size.w + 24 > b.x && y < b.y + b.h + 24 && y + size.h + 24 > b.y);
  const spots: { x: number; y: number; d: number }[] = [];
  for (let dx = -900; dx <= 900; dx += 30) for (let dy = -900; dy <= 900; dy += 30) spots.push({ x: pref.x + dx, y: pref.y + dy, d: Math.hypot(dx, dy * 1.4) });
  const hit = spots.sort((a, b) => a.d - b.d).find((s) => clear(s.x, s.y));
  const snap = (n: number) => Math.round(n / 10) * 10;
  return { x: snap(hit?.x ?? pref.x), y: snap(hit?.y ?? pref.y) };
}

/**
 * The nearest free place on a view for a new box: on one side of the item it goes with (or below everything), clear of
 * every box and group box there.
 */
function freeSpot(p: Project, v: View, at: ViewItem | undefined, dir: Side, type: ElementType): { x: number; y: number } {
  const size = sizeOf(type);
  const boxes = boxesOn(p, v);
  const own = at ? boxes.find((b) => b.id === at.id) : undefined;
  const pref = !own
    ? { x: Math.min(0, ...boxes.map((b) => b.x)), y: Math.max(0, ...boxes.map((b) => b.y + b.h)) + 60 }
    : dir === "left" ? { x: own.x - size.w - 90, y: own.y + (own.h - size.h) / 2 }
    : dir === "right" ? { x: own.x + own.w + 90, y: own.y + (own.h - size.h) / 2 }
    : dir === "above" ? { x: own.x + (own.w - size.w) / 2, y: own.y - size.h - 60 }
    : { x: own.x + (own.w - size.w) / 2, y: own.y + own.h + 60 };
  return spotNear(p, v, type, pref);
}

/** Put tables where they stand on an ER diagram, and mark the view's positions as the ER diagram's. */
function placeTables(v: View, positions: { id: string; x: number; y: number }[]) {
  for (const pos of positions) {
    const it = v.items.find((i) => i.id === pos.id && !i.ref);
    if (it) Object.assign(it, { x: Math.round(pos.x), y: Math.round(pos.y) });
    else v.items.push({ id: pos.id, x: Math.round(pos.x), y: Math.round(pos.y) });
  }
  v.erd = true;
}

/**
 * Copy only the one element a change touches; the rest of the project is shared with the state before, so typing in
 * a big project copies one file's worth, and every box that did not change is not drawn again.
 */
function editElement(s: UiState, id: string, change: (e: PlanElement, p: Project) => void): Project {
  const i = s.project.elements.findIndex((e) => e.id === id);
  if (i < 0) return s.project;
  const elements = [...s.project.elements];
  elements[i] = structuredClone(elements[i]);
  const p = { ...s.project, elements };
  change(elements[i], p);
  return p;
}

/** Copy the project, apply a change, return the copy. */
function edit(s: UiState, change: (p: Project) => void): Project {
  const p = structuredClone(s.project);
  change(p);
  return p;
}

const HISTORY = 100;

const snapshot = (s: UiState): Snapshot => ({ project: s.project, viewId: s.viewId, sel: s.sel, selection: s.selection });

/** New project state plus an undo step. Edits with the same key close together share one step. */
function commit(s: UiState, project: Project, key = ""): Partial<UiState> {
  // Track edits to group boxes in the same undo snapshot as the edit itself, including changes made by Arrange
  // or removing members. Copy changed frames so shared state and older undo snapshots are never mutated here.
  const views = project.views.map((v) => {
    const before = s.project.views.find((old) => old.id === v.id);
    if (!before || before.frames === v.frames) return v;
    let changed = false;
    const frames = v.frames.map((f) => {
      if (f.tone !== "group" || f.edited) return f;
      const old = before.frames.find((fr) => fr.id === f.id);
      if (!old || old === f || JSON.stringify(old) === JSON.stringify(f)) return f;
      changed = true;
      return { ...f, edited: true };
    });
    return changed ? { ...v, frames } : v;
  });
  if (views.some((v, i) => v !== project.views[i])) project = { ...project, views };
  const now = Date.now();
  const merge = key !== "" && s.lastEdit.key === key && now - s.lastEdit.at < 1500;
  return { project, past: merge ? s.past : [...s.past, snapshot(s)].slice(-HISTORY), future: [], lastEdit: { key, at: now },
    ...(s.useCase && !elementById(project, s.useCase) ? { useCase: null } : {}),
    ...(s.tableFocus && !elementById(project, s.tableFocus) ? { tableFocus: null } : {}),
  };
}

/** Undo/redo target: the saved project and selection, checked against what exists in that project. */
/** Something that can be selected: a part, feature, business scenario, line or box. */
const knownId = (p: Project, id: string) =>
  !!elementById(p, id) || isFeatureOrScenario(p, id) || p.relations.some((r) => r.id === id) || !!findFrame(p, id);

function restore(snap: Snapshot): Partial<UiState> {
  const { project } = snap;
  const view = project.views.find((v) => v.id === snap.viewId) ?? project.views[0];
  const exists = (id: string) => knownId(project, id);
  return {
    project,
    viewId: view.id,
    sel: snap.sel && exists(snap.sel) ? snap.sel : (view.owner ?? null),
    selection: snap.selection.filter((id) => view.items.some((i) => i.id === id)),
    lastEdit: { key: "", at: 0 },
  };
}

function foldersFor(p: Project, id: string): string[] {
  return foldersForSelection(p, id);
}

const withOpen = (open: string[], add: string[]) => [...new Set([...open, ...add])];
const toast = (text: string, undo = false) => ({ id: Date.now(), text, undo });
function siblingSlugs(p: Project, el: Pick<PlanElement, "type" | "parent">, exceptId?: string) {
  const folder = TYPES[el.type].folder;
  return new Set(
    p.elements.filter((x) => x.id !== exceptId && x.parent === el.parent && TYPES[x.type].folder === folder).map((x) => x.slug),
  );
}

/** The system-level symbol an element belongs to: itself, or the service (etc.) it sits inside. */
function topLevel(p: Project, id: string): string {
  let el = elementById(p, id);
  const seen = new Set([id]);
  while (el?.parent && !seen.has(el.parent)) { seen.add(el.parent); el = elementById(p, el.parent); }
  return el?.id ?? id;
}

/** Symbols a feature should go through, from what is selected on the canvas. */
function touchesFromSelection(s: UiState): string[] {
  const view = currentView(s);
  const ids = s.selection.filter((id) => view.items.some((i) => i.id === id));
  return [...new Set(ids.map((id) => topLevel(s.project, id)))];
}

const actorsOf = (p: Project, touches: string[]) => touches.filter((t) => elementById(p, t)?.type === "actor");

/** Copy what is selected on the current view. References are left out; they belong to another view. */
function clipOf(s: UiState): Clip | null {
  const view = currentView(s);
  const ids = s.selection.filter((id) => view.items.some((i) => i.id === id && !i.ref));
  if (!ids.length) return null;
  const set = new Set(ids);
  for (const id of set) for (const e of s.project.elements) if (e.parent === id) set.add(e.id);
  const roots = ids.filter((id) => {
    const seen = new Set([id]);
    let at = elementById(s.project, id)?.parent;
    while (at && !seen.has(at)) {
      if (ids.includes(at)) return false;
      seen.add(at);
      at = elementById(s.project, at)?.parent;
    }
    return true;
  });
  const views = s.project.views.filter((v) => v.owner && set.has(v.owner));
  const ends = new Set([...set, ...views.flatMap((v) => v.frames.map((f) => f.id))]);
  return {
    roots, views: structuredClone(views),
    elements: structuredClone(s.project.elements.filter((e) => set.has(e.id))),
    items: structuredClone(view.items.filter((i) => roots.includes(i.id))),
    relations: structuredClone(s.project.relations.filter((r) => ends.has(r.from) && ends.has(r.to))),
  };
}

/** Add copies of clipped symbols to the current view, shifted by an offset. New ids, same names. */
function pasteClip(s: UiState, clip: Clip, offset: number): Partial<UiState> {
  const view = currentView(s);
  const pasted: string[] = [];
  const project = edit(s, (p) => {
    const v = p.views.find((x) => x.id === view.id);
    if (!v) return;
    const idMap = new Map<string, string>();
    const taken = p.elements.map((e) => e.id);
    for (const el of clip.elements) {
      const id = nextId(TYPES[el.type].prefix, taken);
      taken.push(id);
      idMap.set(el.id, id);
    }
    const frameIds = p.views.flatMap((x) => x.frames.map((f) => f.id));
    for (const inside of clip.views) for (const f of inside.frames) {
      const id = f.tone === "boundary" ? `BND-${idMap.get(inside.owner!)}` : nextId("GRP", frameIds);
      frameIds.push(id);
      idMap.set(f.id, id);
    }
    const remap = (text: string) => text.replace(/[A-Za-z][A-Za-z0-9_-]*-\d+/g, (id) => idMap.get(id) ?? id);
    for (const el of clip.elements) {
      const t = TYPES[el.type];
      const id = idMap.get(el.id)!;
      const root = clip.roots.includes(el.id);
      const parent = root ? view.owner : idMap.get(el.parent!);
      const base = el.slug.split("/").pop() ?? slugify(el.name);
      const slug = uniqueSlug((parent ? `${t.folder}/` : "") + base, siblingSlugs(p, { type: el.type, parent }));
      const copy: PlanElement = { ...structuredClone(el), id, slug };
      delete copy.parent;
      if (!clip.cut) { delete copy.build; delete copy.code; delete copy.unplanned; }
      copy.props = copy.props.map(([k, value]) => [k, remap(value)]);
      copy.body = remap(copy.body);
      if (copy.flow) copy.flow = copy.flow.map((st) => ({ ...st, ...(st.from ? { from: idMap.get(st.from) ?? st.from } : {}), ...(st.to ? { to: idMap.get(st.to) ?? st.to } : {}) }));
      // Pasted where its type has other fields (from the system diagram into a symbol, or the other way; into a
      // service split into modules): it takes them.
      const before = fieldsHere(s.project, el);
      const after = fieldsHere(p, { type: el.type, parent });
      if (before.join() !== after.join()) copy.props = fitFields(copy.props, before, after);
      p.elements.push(parent ? { ...copy, parent } : copy);
      const at = clip.items.find((i) => i.id === el.id);
      if (root) {
        v.items.push({ id, x: (at?.x ?? 0) + offset, y: (at?.y ?? 0) + offset });
        pasted.push(id);
      }
    }
    for (const inside of clip.views) {
      const owner = idMap.get(inside.owner!)!;
      let id = `inner-${owner.toLowerCase()}`;
      for (let n = 2; p.views.some((x) => x.id === id); n++) id = `inner-${owner.toLowerCase()}-${n}`;
      p.views.push({ ...structuredClone(inside), id, owner,
        items: inside.items.map((i) => ({ ...i, id: idMap.get(i.id) ?? i.id })),
        frames: inside.frames.map((f) => ({ ...structuredClone(f), id: idMap.get(f.id)!, ...(f.members ? { members: f.members.map((m) => idMap.get(m) ?? m) } : {}) })),
      });
    }
    for (const r of clip.relations) {
      const from = idMap.get(r.from);
      const to = idMap.get(r.to);
      if (from && to) p.relations.push({ ...r, id: nextId("R", p.relations.map((x) => x.id), 3), from, to });
    }
    growBoundary(p, v, pasted);
  });
  return {
    ...commit(s, project),
    selection: pasted,
    sel: pasted[0] ?? s.sel,
    tab: "file",
    toast: toast(pasted.length === 1 ? "Added a copy." : `Added ${pasted.length} copies.`, true),
  };
}

const initial: UiState = {
  project: structuredClone(sampleProject),
  source: null,
  folderSnapshot: null,
  dirty: false,
  projectDialog: null,
  viewOnly: false,
  tableFocus: null,
  viewId: "overview",
  sel: null,
  selection: [],
  tab: "file",
  ctxView: "read",
  scope: "selection",
  query: "",
  openFolders: ["actors", "scenarios", "features"],
  toast: null,
  nameFocus: 0,
  recent: [],
  pinned: [...DEFAULT_QUICK],
  libraryOpen: false,
  shortcutsOpen: false,
  tool: "hand",
  pendingDelete: null,
  featureEdit: null,
  activity: "explorer",
  markdownPath: null,
  markdownDrafts: {},
  markdownMode: "read",
  sidebarOpen: true,
  featureView: "editor",
  featureQuery: "",
  shownFeature: null,
  featureEditFrom: null,
  overviewFrom: null,
  secPage: "checks",
  secFocus: null,
  theme: "system",
  buildPage: "progress",
  rightOpen: true,
  minimap: true,
  treeNames: true,
  notesRaw: false,
  threatView: "diagram",
  secSideWidth: 320,
  featureGroup: "scenario",
  snap: true,
  fitNonce: 0,
  palette: null,
  docOpen: false,
  fileDoc: null,
  aiTools: true,
  aiMode: "chat",
  aiStep: 1,
  agentAsk: { job: "map", target: null, text: "" },
  aiAsk: defaultAsk(),
  aiImport: null,
  aiBaseline: null,
  previousWindowProject: null,
  aiApplied: null,
  lens: "architecture",
  seqFeature: null,
  innerLayout: "auto",
  useCase: null,
  ucTab: "sequence",
  layerQuery: "",
  layerModule: null,
  layerApp: null,
  phaseView: null,
  boardBy: "status",
  apiQuery: "",
  leftWidth: PANEL_DEFAULTS.left,
  rightWidth: PANEL_DEFAULTS.right,
  past: [],
  future: [],
  lastEdit: { key: "", at: 0 },
  clipboard: null,
  pasteCount: 0,
};

export const useStore = create<Store>()(
  persist(
    (rawSet, get, api) => {
      // View only: an action that would change the project is dropped whole, and says why. Switching projects and
      // loading files changed on disk are not edits; they go through api.setState, around this.
      const set = ((partial: Partial<Store> | ((s: Store) => Partial<Store>), replace?: boolean) => {
        const next = typeof partial === "function" ? partial(get()) : partial;
        if (get().viewOnly && next.project && next.project !== get().project) {
          return rawSet({ toast: toast("View only. Switch to Edit in the top bar to change the project.") });
        }
        return replace ? rawSet(next as Store, true) : rawSet(next);
      }) as typeof rawSet;
      return {
      ...initial,

      inspect: (id) => {
        get().select(id);
        set({ rightOpen: true, tab: "file", lens: "architecture", layerQuery: "", layerModule: null, layerApp: null, apiQuery: "" });
      },

      select: (id, keepView = false) =>
        set((s) => {
          // Selecting anything else ends picking symbols for a feature.
          const featureEdit = s.featureEdit && s.featureEdit !== id ? null : s.featureEdit;
          // In the Features section's diagram, nothing selected shows its feature again.
          if (!id) return { sel: featureOnDiagram(s) ? s.shownFeature : null, selection: [], featureEdit, ...(keepView ? {} : { useCase: null }) };
          const p = s.project;
          const v = currentView(s);
          const isElement = !!elementById(p, id);
          const patch: Partial<UiState> = { sel: id, selection: isElement ? [id] : [], featureEdit, openFolders: withOpen(s.openFolders, foldersFor(p, id)) };
          // A symbol or line picked from the Features editor opens on the diagram. The Security section's zone diagram keeps it.
          if (!showsDiagram(s) && s.activity !== "security" && s.activity !== "build" && (isElement || p.relations.some((r) => r.id === id))) patch.activity = "explorer";
          // Picking another feature there lights that one up instead.
          if (featureOnDiagram(s) && p.features.some((f) => f.id === id)) Object.assign(patch, { shownFeature: id, seqFeature: id });
          else if (featureOnDiagram(s) && scenarioById(p, id)) Object.assign(patch, { shownFeature: id, seqFeature: scenarioById(p, id)?.features[0] ?? s.seqFeature });
          if (!keepView && isElement && !v.items.some((i) => i.id === id) && v.owner !== id) patch.viewId = homeViewId(p, id, s.viewId);
          const rel = p.relations.find((r) => r.id === id);
          if (!keepView && rel) patch.viewId = relationViewId(p, rel, s.viewId);
          if (!keepView) patch.useCase = null;
          return patch;
        }),

      setSelection: (ids) =>
        set((s) => {
          const added = ids.find((id) => !s.selection.includes(id));
          const selIsElement = !!s.sel && !!elementById(s.project, s.sel);
          if (!ids.length) return { selection: [], sel: selIsElement ? restingSel(s) : s.sel };
          const sel = added ?? (s.sel && ids.includes(s.sel) ? s.sel : ids[0]);
          return { selection: ids, sel, openFolders: withOpen(s.openFolders, foldersFor(s.project, sel)) };
        }),

      selectAll: () =>
        set((s) => {
          const ids = currentView(s).items.map((i) => i.id);
          return { selection: ids, sel: ids[0] ?? s.sel };
        }),

      enterView: (viewId) =>
        set((s) => {
          const p = s.project;
          const v = p.views.find((x) => x.id === viewId);
          if (!v) return {};
          if (viewId === s.viewId) return { useCase: null };
          let sel = s.sel;
          const el = sel ? elementById(p, sel) : undefined;
          if (el && !v.items.some((i) => i.id === el.id) && v.owner !== el.id) sel = v.owner ?? el.parent ?? null;
          else if (sel && (p.relations.some((r) => r.id === sel) || findFrame(p, sel))) sel = v.owner ?? null;
          const open = v.owner ? withOpen(s.openFolders, [...foldersFor(p, v.owner), `inner:${v.owner}`]) : s.openFolders;
          const selection = sel && v.items.some((i) => i.id === sel) ? [sel] : [];
          return { viewId, sel, selection, openFolders: open, useCase: null };
        }),

      goUp: () => {
        const s = get();
        if (s.useCase) return get().closeUseCase();
        const v = currentView(s);
        if (v.owner) get().enterView(homeViewId(s.project, v.owner, s.project.views[0].id));
      },

      setTab: (tab) => set({ tab }),
      setCtxView: (ctxView) => set({ ctxView }),
      setScope: (scope) => set({ scope }),
      setQuery: (query) => set({ query }),
      toggleFolder: (key) =>
        set((s) => ({ openFolders: s.openFolders.includes(key) ? s.openFolders.filter((k) => k !== key) : [...s.openFolders, key] })),
      showToast: (text) => set({ toast: toast(text) }),
      setLibraryOpen: (libraryOpen) => set({ libraryOpen }),
      setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
      setTool: (tool) => set({ tool }),
      togglePin: (type) =>
        set((s) => {
          const label = TYPES[type].label;
          return s.pinned.includes(type)
            ? { pinned: s.pinned.filter((t) => t !== type), toast: toast(`Unpinned ${label} from the toolbar.`) }
            : { pinned: [...s.pinned, type], toast: toast(`Pinned ${label} to the toolbar.`) };
        }),
      clearRecent: () => set({ recent: [], toast: toast("Cleared the recent symbols.") }),
      requestRename: () => set((s) => (s.sel ? { rightOpen: true, tab: "file", nameFocus: s.nameFocus + 1 } : {})),

      undo: () =>
        set((s) => {
          if (!s.past.length) return { toast: toast("Nothing to undo.") };
          return {
            ...restore(s.past[s.past.length - 1]),
            past: s.past.slice(0, -1),
            future: [snapshot(s), ...s.future].slice(0, HISTORY),
            toast: toast("Undone. Ctrl+Y redoes it."),
          };
        }),

      redo: () =>
        set((s) => {
          if (!s.future.length) return { toast: toast("Nothing to redo.") };
          return {
            ...restore(s.future[0]),
            past: [...s.past, snapshot(s)].slice(-HISTORY),
            future: s.future.slice(1),
            toast: toast("Redone."),
          };
        }),

      addElement: (type, pos, near = false) => {
        const s = get();
        const view = currentView(s);
        const empty = !view.items.length;
        let id = "";
        const project = edit(s, (p) => {
          const v = p.views.find((x) => x.id === view.id);
          let at = pos;
          if (near && pos !== "auto" && v) {
            // Beside the one box selected, else near the middle of the screen: always in a free place.
            const one = s.selection.length === 1 ? v.items.find((i) => i.id === s.selection[0]) : undefined;
            at = one ? freeSpot(p, v, one, "right", type) : spotNear(p, v, type, pos);
          }
          id = createElement(p, type, view.owner, v, at);
        });
        set({
          ...commit(s, project), sel: id, selection: [id], tab: "file", rightOpen: true, nameFocus: s.nameFocus + 1,
          openFolders: withOpen(s.openFolders, foldersFor(project, id)),
          recent: [type, ...s.recent.filter((r) => r !== type)].slice(0, 8),
          // The first box on an empty diagram: the view comes to it at full size.
          ...(empty && pos !== "auto" ? { fitNonce: s.fitNonce + 1 } : {}),
        });
        return id;
      },

      quickAdd: (fromId, type, side, spot) => {
        const s = get();
        const view = currentView(s);
        const from = elementById(s.project, fromId);
        if (!from) return "";
        let id = "";
        const project = edit(s, (p) => {
          const v = p.views.find((x) => x.id === view.id);
          const at = v?.items.find((i) => i.id === fromId);
          if (!v || !at) return;
          id = createElement(p, type, view.owner, v, spot ? spotNear(p, v, type, spot) : freeSpot(p, v, at, side, type));
          const out = side === "right" || side === "below";
          const [a, b] = out ? [fromId, id] : [id, fromId];
          const kind = defaultKind(elementById(p, a)?.type ?? type, elementById(p, b)?.type ?? type);
          p.relations.push({ id: nextId("R", p.relations.map((r) => r.id), 3), from: a, to: b, kind, ...(ASYNC_KINDS.has(kind) ? { async: true } : {}) });
        });
        if (!id) return "";
        set({
          ...commit(s, project), sel: id, selection: [id], tab: "file", rightOpen: true, nameFocus: s.nameFocus + 1,
          openFolders: withOpen(s.openFolders, foldersFor(project, id)),
          recent: [type, ...s.recent.filter((r) => r !== type)].slice(0, 8),
        });
        return id;
      },

      alignSelection: (how) =>
        set((s) => {
          const view = currentView(s);
          const picked = view.items.filter((i) => s.selection.includes(i.id));
          if (picked.length < 2) return {};
          const box = (i: ViewItem) => ({ ...i, ...sizeOf(elementById(s.project, i.id)?.type ?? "note") });
          const boxes = picked.map(box);
          const minX = Math.min(...boxes.map((b) => b.x));
          const maxX = Math.max(...boxes.map((b) => b.x + b.w));
          const minY = Math.min(...boxes.map((b) => b.y));
          const maxY = Math.max(...boxes.map((b) => b.y + b.h));
          const to = new Map<string, { x: number; y: number }>();
          if (how === "spread-x" || how === "spread-y") {
            const horiz = how === "spread-x";
            const order = [...boxes].sort((a, b) => (horiz ? a.x - b.x : a.y - b.y));
            const room = horiz ? maxX - minX - order.reduce((n, b) => n + b.w, 0) : maxY - minY - order.reduce((n, b) => n + b.h, 0);
            const gap = Math.max(20, room / (order.length - 1));
            let at = horiz ? minX : minY;
            for (const b of order) {
              to.set(b.id, horiz ? { x: Math.round(at), y: b.y } : { x: b.x, y: Math.round(at) });
              at += (horiz ? b.w : b.h) + gap;
            }
          } else {
            for (const b of boxes) {
              const x = how === "left" ? minX : how === "right" ? maxX - b.w : how === "center" ? (minX + maxX) / 2 - b.w / 2 : b.x;
              const y = how === "top" ? minY : how === "bottom" ? maxY - b.h : how === "middle" ? (minY + maxY) / 2 - b.h / 2 : b.y;
              to.set(b.id, { x: Math.round(x), y: Math.round(y) });
            }
          }
          const project = edit(s, (p) => {
            const v = p.views.find((x) => x.id === view.id);
            for (const i of v?.items ?? []) {
              const t = to.get(i.id);
              if (t) Object.assign(i, t);
            }
          });
          const said = { left: "their left edges", center: "their centers", right: "their right edges", top: "their tops", middle: "their middles", bottom: "their bottoms", "spread-x": "evenly across", "spread-y": "evenly down" }[how];
          return { ...commit(s, project), toast: toast(how.startsWith("spread") ? `Spaced ${picked.length} boxes ${said}.` : `Lined up ${picked.length} boxes by ${said}.`, true) };
        }),

      applyTemplate: (template) =>
        set((s) => {
          const system = s.project.views.find((v) => !v.owner);
          if (!system) return {};
          const project = edit(s, (p) => {
            p.elements.push(...structuredClone(template.elements));
            p.relations.push(...structuredClone(template.relations));
            p.features.push(...structuredClone(template.features));
            const v = p.views.find((x) => x.id === system.id);
            const from = template.views.find((x) => !x.owner);
            if (v && from) {
              v.items.push(...structuredClone(from.items));
              v.frames.push(...structuredClone(from.frames));
            }
            // The insides the template fills, such as an app server's API split by app.
            for (const inner of template.views.filter((x) => x.owner)) {
              let id = inner.id;
              for (let n = 2; p.views.some((x) => x.id === id); n++) id = `${inner.id}-${n}`;
              p.views.push({ ...structuredClone(inner), id });
            }
          });
          const top = new Set(template.elements.filter((e) => !e.parent).map((e) => e.id));
          const lines = template.relations.filter((r) => top.has(r.from) && top.has(r.to)).length;
          const owners = template.views.filter((x) => x.owner).map((x) => x.owner as string);
          const filled = owners.map((id) => nameOf(template, id));
          // Where several apps call one backend, its inside is split by app; elsewhere it simply has parts.
          const split = owners.some((id) => apiSplit(template, id));
          const inside = !filled.length
            ? ""
            : split
              ? ` Inside ${filled.join(" and ")}, each app has its own endpoints on shared use cases: double-click it to look.`
              : ` ${filled.join(" and ")} ${filled.length === 1 ? "has" : "have"} parts inside: double-click ${filled.length === 1 ? "it" : "one"} to look.`;
          return {
            ...commit(s, project), viewId: system.id, sel: null, selection: [], fitNonce: s.fitNonce + 1,
            toast: toast(`Started from ${template.name}: ${plural("symbol", top.size)} and ${plural("line", lines)}.${inside} Rename and change them as you like.`, true),
          };
        }),

      setRightOpen: (rightOpen) => set({ rightOpen }),
      toggleFocusMode: () =>
        set((s) => {
          const on = s.sidebarOpen || s.rightOpen;
          return { sidebarOpen: !on, rightOpen: !on, toast: toast(on ? "Focus mode: the panels are hidden. Ctrl+. brings them back." : "Panels are back.") };
        }),
      setMinimap: (minimap) => set({ minimap }),
      setTreeNames: (treeNames) => set({ treeNames }),
      setNotesRaw: (notesRaw) => set({ notesRaw }),
      setThreatView: (threatView) => set({ threatView }),
      setSecSideWidth: (secSideWidth) => set({ secSideWidth }),
      saveThreatModel: (doc, opts = {}) =>
        set((s) => ({
          ...commit(s, edit(s, (p) => {
            p.threatModel = structuredClone(doc);
            pruneSecurity(p);
            const move = opts.zone;
            const e = move ? elementById(p, move.id) : undefined;
            if (move && e) {
              const i = e.props.findIndex(([k]) => k.trim().toLowerCase() === "zone");
              if (i >= 0) e.props[i] = [e.props[i][0], move.zone];
              else e.props.push(["zone", move.zone]);
            }
          }), opts.key ?? ""),
          ...(opts.toast ? { toast: toast(opts.toast, true) } : {}),
        })),
      setFeatureGroup: (featureGroup) => set({ featureGroup }),
      setSnap: (snap) => set({ snap, toast: toast(snap ? "Boxes snap to the grid." : "Boxes move freely.") }),
      fitDiagram: () => set((s) => ({ fitNonce: s.fitNonce + 1 })),
      setPalette: (palette) => set({ palette }),
      setDocOpen: (docOpen) => set({ docOpen }),
      openFileDoc: (fileDoc) => set({ fileDoc }),

      addToScreen: (hostId, componentId) => {
        const s = get();
        const host = elementById(s.project, hostId);
        if (!host || componentId === hostId) return "";
        let id = componentId ?? "";
        const project = edit(s, (p) => {
          if (!id) id = createElement(p, "uicomponent", host.parent, p.views.find((v) => v.owner === host.parent), "auto");
          if (p.relations.some((r) => r.from === hostId && r.to === id)) return;
          p.relations.push({ id: nextId("R", p.relations.map((r) => r.id), 3), from: hostId, to: id, kind: "uses" });
        });
        const made = !componentId;
        set({
          ...commit(s, project),
          ...(made
            ? { sel: id, selection: [id], tab: "file", nameFocus: s.nameFocus + 1, recent: ["uicomponent" as ElementType, ...s.recent.filter((r) => r !== "uicomponent")].slice(0, 8) }
            : {}),
          toast: toast(made ? `New component on ${host.name}. Type its name.` : `${nameOf(project, id)} is now on ${host.name}.`, true),
        });
        return id;
      },

      addTable: (dbId) => {
        const s = get();
        const db = elementById(s.project, dbId);
        if (!db) return "";
        let id = "";
        const project = edit(s, (p) => {
          const taken = new Set(p.elements.filter((e) => e.parent === dbId).map((e) => e.name.toLowerCase()));
          let name = "new_table";
          for (let n = 2; taken.has(name); n++) name = `new_table_${n}`;
          const v = p.views.find((x) => x.owner === dbId);
          id = createElement(p, "entity", dbId, v, "auto", name);
          // Tables already placed on the ER diagram: the new one goes right of them, not over them.
          if (v?.erd) {
            const placed = tablesOf(p, dbId).flatMap((t) => {
              const it = t.el && t.el.id !== id ? v.items.find((i) => i.id === t.el?.id && !i.ref) : undefined;
              return it ? [{ x: it.x, y: it.y, w: cardSize(t, true).w }] : [];
            });
            const it = v.items.find((i) => i.id === id);
            if (it) Object.assign(it, nextCardSpot(placed));
          }
        });
        set({ ...commit(s, project), sel: id, selection: [id], tab: "file", tableFocus: id, toast: toast(`New table in ${db.name}. Type its name, then add its columns.`, true) });
        return id;
      },

      setColumns: (entityId, cols) =>
        set((s) =>
          commit(s, edit(s, (p) => {
            const before = tablesOf(p);
            const e = elementById(p, entityId);
            if (!e) return;
            e.body = withColumns(e.body, cols);
            maintainTableLinks(p, before, entityId, cols);
          }), `cols:${entityId}`),
        ),

      clearTableFocus: () => set({ tableFocus: null }),

      moveTables: (viewId, positions) =>
        set((s) =>
          commit(s, edit(s, (p) => {
            const v = p.views.find((x) => x.id === viewId);
            if (v) placeTables(v, positions);
          })),
        ),

      setLink: (entityId, column, change) =>
        set((s) => {
          const el = elementById(s.project, entityId);
          const table = tablesOf(s.project).find((t) => t.key === entityId);
          if (!el || !table) return {};
          const rows = columnRows(table);
          const i = rows.findIndex((r) => r.name === column);
          if (i < 0) return {};
          let rules = rows[i].rules;
          if (change.one !== undefined) rules = toggleRule(rules, "unique", change.one);
          if (change.optional !== undefined) rules = toggleRule(toggleRule(rules, "not null", false), "nullable", change.optional);
          if (change.unlink) {
            // Without its rule, a column called like ticket_id would still link by its name, so "no fk" says it does not.
            const r = ruleSet(rules);
            rules = toggleRule(r.fk ? makeRules({ ...r, fk: undefined }) : rules, "no fk", !r.fk || /_id$/i.test(column));
            rules = toggleRule(toggleRule(rules, "unique", false), "nullable", false);
          }
          rows[i] = { ...rows[i], rules };
          const project = edit(s, (p) => {
            const e = elementById(p, entityId);
            if (e) e.body = withColumns(e.body, rows);
          });
          return { ...commit(s, project), ...(change.unlink ? { toast: toast(`${el.name}.${column} no longer links to another table. The column stays.`, true) } : {}) };
        }),

      makeJoinTable: (entityId, column) =>
        set((s) => {
          const el = elementById(s.project, entityId);
          const dbId = el?.parent;
          if (!el) return {};
          const tables = tablesOf(s.project, dbId);
          const link = tableLinks(tables).find((l) => l.from === entityId && l.column === column);
          const child = tables.find((t) => t.key === entityId);
          const parent = link && tables.find((t) => t.key === link.to);
          if (!link || !child || !parent) return {};
          const pkOf = (t: Table) => t.columns.find((c) => c.pk) ?? { name: "id", type: "uuid" };
          const [cPk, pPk] = [pkOf(child), pkOf(parent)];
          const a = `${singular(child.name)}_${cPk.name}`;
          let b = `${singular(parent.name)}_${pPk.name}`;
          if (b === a) b = `related_${b}`;
          const taken = new Set(tables.map((t) => t.name.toLowerCase()));
          let name = `${child.name}_${parent.name}`;
          for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${child.name}_${parent.name}_${n}`;
          let id = "";
          const project = edit(s, (p) => {
            const v = p.views.find((x) => x.owner === dbId);
            id = createElement(p, "entity", dbId, v, "auto", name);
            const join = elementById(p, id);
            if (join) {
              join.body = withColumns(join.body, [
                { name: a, type: cPk.type || "uuid", rules: `primary key; fk → ${child.name}.${cPk.name}` },
                { name: b, type: pPk.type || "uuid", rules: `primary key; fk → ${parent.name}.${pPk.name}` },
              ]);
            }
            // The column that made it one-to-many goes: the join table holds the link now.
            const c = elementById(p, entityId);
            if (c) c.body = withColumns(c.body, columnRows(child).filter((r) => r.name !== column));
            // On an ER diagram already arranged by hand, the join table goes between the two tables.
            const it = v?.items.find((x) => x.id === id);
            const at = (key: string) => v?.items.find((x) => x.id === key && !x.ref);
            const ca = at(child.key);
            const cb = at(parent.key);
            if (v?.erd && it && ca && cb) Object.assign(it, { x: Math.round((ca.x + cb.x) / 2), y: Math.round(Math.max(ca.y, cb.y) + 260) });
          });
          return {
            ...commit(s, project), sel: id, selection: [id], tab: "file",
            toast: toast(`Many ${child.name} to many ${parent.name}: the join table ${name} holds the link, in place of ${child.name}.${column}.`, true),
          };
        }),

      reverseLink: (entityId, column) =>
        set((s) => {
          const el = elementById(s.project, entityId);
          const dbId = el?.parent;
          if (!el) return {};
          const tables = tablesOf(s.project, dbId);
          const link = tableLinks(tables).find((l) => l.from === entityId && l.column === column);
          const child = tables.find((t) => t.key === entityId);
          const parent = link && tables.find((t) => t.key === link.to);
          if (!link || !child || !parent?.el) return {};
          const pk = child.columns.find((c) => c.pk) ?? { name: "id", type: "uuid" };
          const taken = new Set(parent.columns.map((c) => c.name.toLowerCase()));
          let name = `${singular(child.name)}_${pk.name}`;
          for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${singular(child.name)}_${pk.name}_${n}`;
          const project = edit(s, (p) => {
            const c = elementById(p, child.key);
            if (c) c.body = withColumns(c.body, columnRows(child).filter((r) => r.name !== column));
            const t = elementById(p, parent.key);
            if (t) t.body = withColumns(t.body, [...columnRows(parent), { name, type: pk.type || "uuid", rules: `fk → ${child.name}.${pk.name}` }]);
          });
          return {
            ...commit(s, project),
            toast: toast(`One ${singular(child.name)} to many ${parent.name}: ${parent.name}.${name} points at ${child.name} now, in place of ${child.name}.${column}.`, true),
          };
        }),

      askConvertLink: (entityId, column, kind) => {
        const el = elementById(get().project, entityId);
        if (!el) return;
        const table = tablesOf(get().project).find((t) => t.key === entityId);
        const row = table?.columns.find((c) => c.name === column);
        get().askFirst({ title: kind === "nn" ? "Create a many-to-many link?" : "Move the foreign key?",
          intro: kind === "nn" ? "A join table will replace this column:" : "A column in the other table will replace this column:",
          details: [`${el.name}.${column}${row?.rules ? ` (${row.rules})` : ""}`], confirm: "Change link", icon: "relation", safe: true,
          run: () => kind === "nn" ? get().makeJoinTable(entityId, column) : get().reverseLink(entityId, column),
        });
      },

      arrangeTables: (viewId) =>
        set((s) => {
          const v = s.project.views.find((x) => x.id === viewId);
          if (!v?.owner) return {};
          const tables = tablesOf(s.project, v.owner).filter((t) => t.el);
          const layout = erdLayout(tables, true);
          const project = edit(s, (p) => {
            const w = p.views.find((x) => x.id === viewId);
            if (w) placeTables(w, tables.flatMap((t) => (t.el && layout.get(t.key) ? [{ id: t.el.id, ...(layout.get(t.key) as { x: number; y: number }) }] : [])));
          });
          return { ...commit(s, project), toast: toast("Arranged the tables: the ones others point at on the left.", true) };
        }),

      takeOffScreen: (hostId, componentId) =>
        set((s) => ({
          ...commit(s, edit(s, (p) => {
            p.relations = p.relations.filter((r) => !(r.from === hostId && r.to === componentId));
          })),
          toast: toast(`Took ${nameOf(s.project, componentId)} off ${nameOf(s.project, hostId)}. The component itself stays.`, true),
        })),

      updateElement: (id, patch, alone = false) =>
        set((s) => {
          const change = (e: PlanElement, p: Project) => {
            const before = patch.name !== undefined && e.type === "entity" ? tablesOf(p) : null;
            Object.assign(e, patch);
            if (patch.name !== undefined) {
              const dir = e.slug.includes("/") ? e.slug.slice(0, e.slug.lastIndexOf("/") + 1) : "";
              e.slug = uniqueSlug(dir + slugify(patch.name), siblingSlugs(p, e, id));
            }
            if (before) maintainTableLinks(p, before, id);
          };
          const project = patch.name !== undefined && elementById(s.project, id)?.type === "entity"
            ? edit(s, (p) => { const e = elementById(p, id); if (e) change(e, p); })
            : editElement(s, id, change);
          return commit(s, project, alone ? "" : `el:${id}:${Object.keys(patch).join()}`);
        }),

      setProp: (id, index, key, value) =>
        set((s) => commit(s, editElement(s, id, (e) => { if (e.props[index]) e.props[index] = [key, value]; }), `prop:${id}:${index}`)),
      addProp: (id) => set((s) => commit(s, edit(s, (p) => { elementById(p, id)?.props.push(["field", ""]); }))),
      // The same merge key as setProp at that place, so typing on into the field is one undo step.
      insertProp: (id, at, key, value) =>
        set((s) => commit(s, editElement(s, id, (e) => { e.props.splice(Math.min(at, e.props.length), 0, [key, value]); }), `prop:${id}:${at}`)),
      removeProp: (id, index) => set((s) => commit(s, edit(s, (p) => { const e = elementById(p, id); if (e) e.props.splice(index, 1); }))),

      dropItems: (viewId, drops) =>
        set((s) => {
          const project = edit(s, (p) => {
            const v = p.views.find((x) => x.id === viewId);
            if (!v) return;
            for (const d of drops) {
              const it = v.items.find((i) => i.id === d.id);
              if (it) Object.assign(it, { x: Math.round(d.x), y: Math.round(d.y) });
            }
            growBoundary(p, v, drops.map((d) => d.id));
            reflowLayers(p, v);
          });
          return commit(s, project);
        }),

      nudge: (dx, dy) =>
        set((s) => {
          const view = currentView(s);
          const frame = s.sel ? view.frames.find((f) => f.id === s.sel) : undefined;
          const ids = new Set(frame ? frameMembers(s.project, view, frame) : s.selection);
          if (!ids.size && !frame) return {};
          const project = edit(s, (p) => {
            const v = p.views.find((x) => x.id === view.id);
            if (!v) return;
            for (const it of v.items) if (ids.has(it.id)) { it.x += dx; it.y += dy; }
            const f = frame && v.frames.find((x) => x.id === frame.id);
            if (f) { f.x += dx; f.y += dy; }
            if (!frame) growBoundary(p, v, [...ids]);
          });
          return commit(s, project, "nudge");
        }),

      resizeFrame: (frameId, rect) =>
        set((s) => {
          let note = "";
          const project = edit(s, (p) => {
            const v = p.views.find((x) => x.id === s.viewId);
            const f = v?.frames.find((x) => x.id === frameId);
            if (!v || !f) return;
            const before = { x: f.x, y: f.y, w: f.w, h: f.h };
            Object.assign(f, { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h) });
            if (f.tone === "boundary") {
              // The outline can shrink down to its parts, never over them.
              if (keepPartsInside(p, v)) note = "The outline stays around the parts inside it. Move or delete parts to make it smaller.";
              pushOutside(p, v, f, before);
              return;
            }
            // Resizing a group changes only its outline, never its membership.
          });
          return note ? { ...commit(s, project), toast: toast(note, true) } : commit(s, project);
        }),

      fitFrame: (frameId) =>
        set((s) => {
          const view = currentView(s);
          let fitted = false;
          const project = edit(s, (p) => {
            const v = p.views.find((x) => x.id === view.id);
            const f = v?.frames.find((x) => x.id === frameId);
            if (!v || !f) return;
            const boxes = frameMembers(p, v, f).flatMap((id) => {
              const it = v.items.find((i) => i.id === id);
              const el = elementById(p, id);
              if (!it || !el) return [];
              const z = sizeOf(el.type);
              return [{ x1: it.x, y1: it.y, x2: it.x + z.w, y2: it.y + z.h }];
            });
            if (!boxes.length) return;
            const x1 = Math.min(...boxes.map((b) => b.x1)) - 24;
            const y1 = Math.min(...boxes.map((b) => b.y1)) - 40;
            const x2 = Math.max(...boxes.map((b) => b.x2)) + 24;
            const y2 = Math.max(...boxes.map((b) => b.y2)) + 24;
            const before = { x: f.x, y: f.y, w: f.w, h: f.h };
            Object.assign(f, { x: Math.round(x1), y: Math.round(y1), w: Math.round(x2 - x1), h: Math.round(y2 - y1) });
            if (f.tone === "boundary") pushOutside(p, v, f, before);
            fitted = true;
          });
          if (!fitted) return { toast: toast("There is nothing inside to fit around yet.") };
          return { ...commit(s, project), toast: toast("Fitted the outline to what is inside.", true) };
        }),

      addGroup: (pos) =>
        set((s) => {
          const view = currentView(s);
          let id = "";
          const project = edit(s, (p) => {
            const v = p.views.find((x) => x.id === view.id);
            if (!v) return;
            id = nextId("GRP", p.views.flatMap((x) => x.frames.map((f) => f.id)));
            const box = { x: Math.round(pos.x - 150), y: Math.round(pos.y - 110), w: 300, h: 220 };
            v.frames.push({ id, label: "New group", tone: "group", ...box, members: [], edited: false });
          });
          return {
            ...commit(s, project), sel: id, selection: [], tab: "file", nameFocus: s.nameFocus + 1,
            toast: toast('Empty box added. Position it, then choose "Group everything inside" to group its symbols.'),
          };
        }),

      groupContents: (frameId) =>
        set((s) => {
          const view = currentView(s);
          const frame = view.frames.find((f) => f.id === frameId && f.tone === "group");
          if (!frame) return {};
          const inside = view.items.filter((it) => {
            const el = elementById(s.project, it.id);
            if (!el) return false;
            const z = sizeOf(el.type);
            return it.x >= frame.x && it.y >= frame.y && it.x + z.w <= frame.x + frame.w && it.y + z.h <= frame.y + frame.h;
          }).map((it) => it.id);
          const added = inside.filter((id) => !frame.members?.includes(id));
          if (!added.length) return { toast: toast(inside.length ? "Every symbol inside is already in this group." : "Place symbols fully inside the box first.") };
          const project = edit(s, (p) => {
            const v = p.views.find((v) => v.id === view.id)!;
            for (const f of v.frames) {
              if (f.id === frameId) f.members = [...new Set([...(f.members ?? []), ...inside])];
              else if (f.tone === "group" && f.members) f.members = f.members.filter((id) => !inside.includes(id));
            }
          });
          return { ...commit(s, project), toast: toast(`Added ${plural("symbol", added.length)} to ${frame.label || "the group"}.`, true) };
        }),

      clearGroup: (frameId) =>
        set((s) => {
          const view = currentView(s);
          const frame = view.frames.find((f) => f.id === frameId && f.tone === "group");
          if (!frame?.members?.length) return {};
          const project = edit(s, (p) => {
            p.views.find((v) => v.id === view.id)!.frames.find((f) => f.id === frameId)!.members = [];
          });
          return { ...commit(s, project), toast: toast("Ungrouped all symbols. The box and symbols stay in place.", true) };
        }),

      groupSelection: () =>
        set((s) => {
          const view = currentView(s);
          const ids = s.selection.filter((id) => view.items.some((i) => i.id === id));
          if (!ids.length) return { toast: toast("Select symbols first (Ctrl+click or Shift+drag), then press Ctrl+G.") };
          let id = "";
          const project = edit(s, (p) => {
            const v = p.views.find((x) => x.id === view.id);
            if (!v) return;
            const boxes = ids.flatMap((mid) => {
              const it = v.items.find((i) => i.id === mid);
              const el = elementById(p, mid);
              if (!it || !el) return [];
              const z = sizeOf(el.type);
              return [{ x1: it.x, y1: it.y, x2: it.x + z.w, y2: it.y + z.h }];
            });
            const x1 = Math.min(...boxes.map((b) => b.x1)) - 20;
            const y1 = Math.min(...boxes.map((b) => b.y1)) - 40;
            const x2 = Math.max(...boxes.map((b) => b.x2)) + 20;
            const y2 = Math.max(...boxes.map((b) => b.y2)) + 20;
            for (const f of v.frames) if (f.members) f.members = f.members.filter((m) => !ids.includes(m));
            id = nextId("GRP", p.views.flatMap((x) => x.frames.map((f) => f.id)));
            v.frames.push({ id, label: "New group", tone: "group", x: Math.round(x1), y: Math.round(y1), w: Math.round(x2 - x1), h: Math.round(y2 - y1), members: ids, edited: true });
          });
          return {
            ...commit(s, project), sel: id, selection: [], tab: "file", nameFocus: s.nameFocus + 1,
            toast: toast(`Put ${plural("symbol", ids.length)} in a new box. Type a name for it.`, true),
          };
        }),

      updateFrame: (frameId, patch) =>
        set((s) =>
          commit(s, edit(s, (p) => {
            const f = p.views.find((v) => v.id === s.viewId)?.frames.find((x) => x.id === frameId);
            if (!f) return;
            const rounded = Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, typeof v === "number" ? Math.round(v) : v]));
            Object.assign(f, rounded);
          }), `frame:${frameId}:${Object.keys(patch).join()}`),
        ),

      moveGroup: (viewId, frameId, pos, members) =>
        set((s) =>
          commit(s, edit(s, (p) => {
            const v = p.views.find((x) => x.id === viewId);
            const f = v?.frames.find((x) => x.id === frameId);
            if (!v || !f) return;
            Object.assign(f, { x: Math.round(pos.x), y: Math.round(pos.y) });
            for (const m of members) {
              const it = v.items.find((i) => i.id === m.id);
              if (it) Object.assign(it, { x: Math.round(m.x), y: Math.round(m.y) });
            }
          })),
        ),

      removeFromGroup: (frameId, elementId) =>
        set((s) => {
          const name = nameOf(s.project, elementId);
          let label = "the group";
          const project = edit(s, (p) => {
            const v = p.views.find((x) => x.id === s.viewId);
            const f = v?.frames.find((x) => x.id === frameId);
            if (!v || !f?.members) return;
            label = f.label || label;
            f.members = f.members.filter((m) => m !== elementId);
            // Move it just outside the box so the picture matches the membership.
            const it = v.items.find((i) => i.id === elementId);
            if (it) it.x = f.x + f.w + 40;
          });
          return { ...commit(s, project), toast: toast(`Took ${name} out of ${label}.`, true) };
        }),

      deleteGroup: (frameId) =>
        set((s) => {
          let label = "group";
          const project = edit(s, (p) => {
            const v = p.views.find((x) => x.id === s.viewId);
            if (!v) return;
            label = v.frames.find((f) => f.id === frameId)?.label || label;
            v.frames = v.frames.filter((f) => f.id !== frameId);
            p.relations = p.relations.filter((r) => r.from !== frameId && r.to !== frameId);
            pruneSecurity(p);
          });
          return {
            ...commit(s, project), sel: currentView(s).owner ?? null, selection: [],
            toast: toast(`Deleted the ${label} box. The symbols inside stay.`, true),
          };
        }),

      removeFromView: (id) =>
        set((s) => {
          const view = currentView(s);
          if (!view.items.some((i) => i.id === id)) return {};
          const name = nameOf(s.project, id);
          const project = edit(s, (p) => {
            const v = p.views.find((x) => x.id === view.id);
            if (!v) return;
            reflowAfter(p, () => {
              v.items = v.items.filter((i) => i.id !== id);
              for (const f of v.frames) if (f.members) f.members = f.members.filter((m) => m !== id);
            });
          });
          return {
            ...commit(s, project), sel: view.owner ?? null, selection: [],
            toast: toast(`Removed ${name} from this view. Its file is kept in the file tree.`, true),
          };
        }),

      showOnView: (id) => set((s) => {
        const el = elementById(s.project, id);
        const v = currentView(s);
        if (!el || v.items.some((i) => i.id === id) || v.owner === id) return {};
        const project = edit(s, (p) => {
          const view = p.views.find((x) => x.id === v.id)!;
          placePart(p, view, id);
          const item = view.items.find((i) => i.id === id);
          if (item && el.parent !== v.owner) item.ref = true;
          growBoundary(p, view, [id]);
        });
        return { ...commit(s, project), sel: id, selection: [id], fitNonce: s.fitNonce + 1, toast: toast(`Showing ${el.name} on this diagram.`, true) };
      }),

      deleteElement: (id) =>
        set((s) => {
          const name = nameOf(s.project, id);
          const project = edit(s, (p) => reflowAfter(p, () => removeElements(p, [id])));
          const viewId = project.views.some((v) => v.id === s.viewId) ? s.viewId : project.views[0].id;
          return { ...commit(s, project), viewId, sel: null, selection: [], toast: toast(`Deleted ${name}.`, true) };
        }),

      deleteSelection: () => {
        const s = get();
        const view = currentView(s);
        const ids = s.selection.filter((id) => view.items.some((i) => i.id === id));
        if (ids.length) {
          const refs = new Set(ids.filter((id) => view.items.find((i) => i.id === id)?.ref));
          const real = ids.filter((id) => !refs.has(id));
          const what = ids.length === 1 ? nameOf(s.project, ids[0]) : plural("symbol", ids.length);
          set((st) => {
            const project = edit(st, (p) =>
              reflowAfter(p, () => {
                const v = p.views.find((x) => x.id === view.id);
                if (v) {
                  v.items = v.items.filter((i) => !refs.has(i.id));
                  for (const f of v.frames) if (f.members) f.members = f.members.filter((m) => !refs.has(m));
                }
                removeElements(p, real);
              }),
            );
            const viewId = project.views.some((v) => v.id === st.viewId) ? st.viewId : project.views[0].id;
            return { ...commit(st, project), viewId, sel: view.owner ?? null, selection: [], toast: toast(`Deleted ${what}.`, true) };
          });
          return;
        }
        const sel = s.sel;
        if (!sel) return;
        if (view.frames.some((f) => f.id === sel && f.tone === "boundary")) {
          const owner = view.owner ? nameOf(s.project, view.owner) : "its owner";
          set({ toast: toast(`This outline is ${owner} itself. To delete ${owner}, go back up and delete it there.`) });
          return;
        }
        if (s.project.relations.some((r) => r.id === sel)) get().deleteRelation(sel);
        else if (view.frames.some((f) => f.id === sel && f.tone === "group")) get().deleteGroup(sel);
        else if (s.project.features.some((f) => f.id === sel)) get().deleteFeature(sel);
        else if (scenarioById(s.project, sel)) get().deleteScenario(sel);
      },

      askDelete: () => {
        const s = get();
        const view = currentView(s);
        const ids = s.selection.filter((id) => view.items.some((i) => i.id === id && !i.ref));
        if (ids.length) {
          const withContent = ids.map((id) => ({ id, what: elementContent(s.project, id) })).filter((x) => x.what.length);
          if (!withContent.length) return get().deleteSelection();
          const one = ids.length === 1;
          set({
            pendingDelete: {
              title: one ? `Delete ${nameOf(s.project, ids[0])}?` : `Delete ${ids.length} symbols?`,
              intro: one
                ? "It has content that will be deleted with it:"
                : `${withContent.length === ids.length ? "All of them have" : `${withContent.length} of them have`} content that will be deleted:`,
              details: one ? withContent[0].what : withContent.map((x) => `${nameOf(s.project, x.id)}: ${x.what.join(", ")}`),
              run: () => { set({ viewId: view.id, selection: [...s.selection], sel: s.sel }); get().deleteSelection(); },
            },
          });
          return;
        }
        const sel = s.sel;
        // The feature lit in the Features section's diagram is not something clicked there; it is deleted in its editor.
        if (featureOnDiagram(s) && sel === s.shownFeature) return;
        if (!s.selection.length && sel && s.project.features.some((f) => f.id === sel)) return get().askDeleteFeature(sel);
        if (!s.selection.length && sel && scenarioById(s.project, sel)) return get().askDeleteScenario(sel);
        if (!s.selection.length && sel && s.project.relations.some((r) => r.id === sel)) return get().askDeleteRelation(sel);
        if (!s.selection.length && sel && view.frames.some((f) => f.id === sel && f.tone === "group")) return get().askDeleteGroup(sel);
        get().deleteSelection();
      },

      askDeleteElement: (id) => {
        const s = get();
        const what = elementContent(s.project, id);
        if (!what.length) return get().deleteElement(id);
        set({ pendingDelete: { title: `Delete ${nameOf(s.project, id)}?`, intro: "It has content that will be deleted with it:", details: what, run: () => get().deleteElement(id) } });
      },

      askDeleteFeature: (id) => {
        const s = get();
        const what = featureContent(s.project, id);
        if (!what.length) return get().deleteFeature(id);
        set({ pendingDelete: { title: `Delete the feature ${nameOf(s.project, id)}?`, intro: "It has content that will be deleted with it:", details: what, run: () => get().deleteFeature(id) } });
      },

      askDeleteScenario: (id) => {
        const s = get();
        const what = scenarioContent(s.project, id);
        if (!what.length) return get().deleteScenario(id);
        set({ pendingDelete: { title: `Delete the business scenario ${nameOf(s.project, id)}?`, intro: "It has content that will be deleted with it:", details: what, run: () => get().deleteScenario(id) } });
      },

      askDeleteRelation: (id) => {
        const s = get();
        const what = relationContent(s.project, id);
        if (!what.length) return get().deleteRelation(id);
        const r = s.project.relations.find((x) => x.id === id);
        const title = r ? `Delete the line ${nameOf(s.project, r.from)} ${r.kind} ${nameOf(s.project, r.to)}?` : "Delete this line?";
        set({ pendingDelete: { title, intro: "It has content that will be deleted with it:", details: what, run: () => get().deleteRelation(id) } });
      },

      askDeleteGroup: (frameId) => {
        const s = get();
        const frame = currentView(s).frames.find((f) => f.id === frameId);
        if (!frame) return;
        const lines = s.project.relations.filter((r) => r.from === frameId || r.to === frameId).length;
        const named = !!frame.label?.trim() && frame.label.trim() !== "New group";
        const members = frame.members?.length ?? 0;
        const what = [
          ...(named ? [`its name: ${frame.label}`] : []),
          ...(members ? [`its grouping of ${plural("symbol", members)}`] : []),
          ...(lines ? [`${lines === 1 ? "a line" : `${lines} lines`} to or from it`] : []),
          ...(frame.edited === true ? ["changes to this box and its layout"] : frame.edited === undefined ? ["its saved layout"] : []),
        ];
        get().askFirst({
          title: `Delete the ${frame.label?.trim() || "group"} box?`,
          intro: "The symbols inside stay. This goes with the box:",
          details: what,
          run: () => get().deleteGroup(frameId),
        });
      },

      askFirst: (pending) => (pending.details.length ? set({ pendingDelete: pending }) : pending.run()),

      askArrange: () => {
        const s = get();
        const view = currentView(s);
        const owner = view.owner ? elementById(s.project, view.owner) : undefined;
        const parts = view.items.length;
        // With one symbol or none there is nothing to lose: Arrange says so itself.
        if (parts < 2) return get().arrangeView();
        const boxes = view.frames.filter((f) => f.tone === "group").length;
        set({
          pendingDelete: {
            title: owner ? `Arrange the inside of ${owner.name}?` : "Arrange this diagram?",
            intro: "Every symbol on it moves to its usual place, and where you put them by hand is not kept:",
            details: [`${parts} symbols move`, ...(boxes ? [`${boxes === 1 ? "a group box fits" : `${boxes} group boxes fit`} around its symbols again`] : [])],
            note: "One Undo puts every symbol back where it was.",
            confirm: "Arrange",
            icon: "board",
            safe: true,
            run: () => get().arrangeView(),
          },
        });
      },

      confirmDelete: () => {
        const pending = get().pendingDelete;
        set({ pendingDelete: null });
        pending?.run();
      },

      cancelDelete: () => set({ pendingDelete: null }),

      copySelection: () =>
        set((s) => {
          const clip = clipOf(s);
          if (!clip) return { toast: toast("Select symbols to copy first.") };
          return { clipboard: clip, pasteCount: 0, toast: toast(`Copied ${plural("symbol", clip.elements.length)}. Ctrl+V pastes.`) };
        }),

      cutSelection: () => {
        const clip = clipOf(get());
        if (!clip) {
          set({ toast: toast("Select symbols to cut first.") });
          return;
        }
        const selected = [...clip.roots];
        const viewId = get().viewId;
        get().askFirst({ title: "Cut the selected symbols?", intro: "The symbols and everything inside them are copied, then removed. Links from other parts, features and security records are affected:",
          details: selected.flatMap((id) => elementContent(get().project, id)), confirm: "Cut",
          run: () => { set({ clipboard: { ...clip, cut: true }, pasteCount: 0, viewId }); get().setSelection(selected); get().deleteSelection(); },
        });
      },

      paste: () =>
        set((s) => {
          if (!s.clipboard?.elements.length) return { toast: toast("Nothing to paste. Copy symbols first with Ctrl+C.") };
          return { ...pasteClip(s, s.clipboard, 30 * (s.pasteCount + 1)), pasteCount: s.pasteCount + 1, ...(s.clipboard.cut ? { clipboard: null } : {}) };
        }),

      duplicateSelection: () =>
        set((s) => {
          const clip = clipOf(s);
          return clip ? pasteClip(s, clip, 30) : { toast: toast("Select symbols to duplicate first.") };
        }),

      createInnerView: (ownerId) =>
        set((s) => {
          const existing = innerViewOf(s.project, ownerId);
          if (existing) return { viewId: existing.id, sel: ownerId, selection: [] };
          const viewId = `inner-${ownerId.toLowerCase()}`;
          const project = edit(s, (p) => {
            const owner = elementById(p, ownerId);
            if (!owner) return;
            const ins = [...new Set(p.relations.filter((r) => r.to === ownerId && elementById(p, r.from)).map((r) => r.from))];
            const outs = [...new Set(p.relations.filter((r) => r.from === ownerId && elementById(p, r.to)).map((r) => r.to))];
            const rows = Math.max(ins.length, outs.length, 3);
            p.views.push({
              id: viewId, name: owner.name, owner: ownerId, level: `Level 2 · inside one ${TYPES[owner.type].label.toLowerCase()}`,
              items: [
                ...ins.map((id, i) => ({ id, x: 0, y: i * 130, ref: true })),
                ...outs.map((id, i) => ({ id, x: 1010, y: i * 130, ref: true })),
              ],
              frames: [{ id: `BND-${ownerId}`, tone: "boundary", x: 225, y: -50, w: 725, h: rows * 130 + 60 }],
            });
            const created = p.views[p.views.length - 1];
            for (const child of p.elements.filter((e) => e.parent === ownerId)) if (!created.items.some((i) => i.id === child.id)) placePart(p, created, child.id);
            growBoundary(p, created, created.items.map((i) => i.id));
          });
          return {
            ...commit(s, project), viewId, sel: ownerId, selection: [],
            openFolders: withOpen(s.openFolders, [...foldersFor(project, ownerId), `inner:${ownerId}`]),
            toast: toast("Inner view created. The toolbar now suggests what usually goes inside. Connect them to the dashed references."),
          };
        }),

      addRelation: (from, to) =>
        set((s) => {
          if (from === to) return {};
          const a = elementById(s.project, from);
          const b = elementById(s.project, to);
          const validEnd = (id: string) => !!elementById(s.project, id) || findFrame(s.project, id)?.tone === "group";
          if (!a || !validEnd(to)) return {};
          const existing = s.project.relations.find((r) => r.from === from && r.to === to);
          if (existing) return { sel: existing.id, selection: [], tab: "file", rightOpen: true };
          const kind = a && b ? defaultKind(a.type, b.type) : "calls";
          let id = "";
          const project = edit(s, (p) => {
            id = nextId("R", p.relations.map((r) => r.id), 3);
            p.relations.push({ id, from, to, kind, ...(ASYNC_KINDS.has(kind) ? { async: true } : {}) });
          });
          return {
            ...commit(s, project), sel: id, selection: [], tab: "file", rightOpen: true,
            toast: toast(`New relation: ${nameOf(s.project, from)} ${kind} ${nameOf(s.project, to)}. Change the kind on the right.`, true),
          };
        }),

      updateRelation: (id, patch) =>
        set((s) =>
          commit(s, edit(s, (p) => {
            const r = p.relations.find((x) => x.id === id);
            if (!r) return;
            Object.assign(r, patch);
            if (patch.kind !== undefined && patch.async === undefined) r.async = ASYNC_KINDS.has(patch.kind);
            if (patch.auth !== undefined && !patch.auth.trim()) delete r.auth;
          }), `rel:${id}:${Object.keys(patch).join()}`),
        ),

      deleteRelation: (id) =>
        set((s) => ({
          ...commit(s, edit(s, (p) => {
            p.relations = p.relations.filter((r) => r.id !== id);
            pruneSecurity(p);
          })),
          sel: currentView(s).owner ?? null,
          selection: [],
          toast: toast("Line deleted.", true),
        })),

      addFeature: (status = "Backlog", scenario, phase) =>
        set((s) => {
          let id = "";
          const project = edit(s, (p) => {
            id = nextId("FEAT", p.features.map((f) => f.id), 3);
            p.features.push({
              id, slug: `${id.toLowerCase()}-new-feature`, name: "New feature", status, priority: "P2",
              actors: [], touches: [], story: "", criteria: [], steps: {}, ...(phase ? { phase } : {}),
            });
            scenarioById(p, scenario)?.features.push(id);
          });
          return {
            ...commit(s, project), sel: id, selection: [], tab: "file", featureEdit: null, featureEditFrom: null, nameFocus: s.nameFocus + 1,
            activity: "features", sidebarOpen: true, featureView: "editor", featureQuery: "",
            openFolders: withOpen(s.openFolders, ["features"]),
          };
        }),

      createFeatureFromSelection: () =>
        set((s) => {
          const touches = touchesFromSelection(s);
          if (!touches.length) return { toast: toast("Select the symbols this feature goes through first.") };
          let id = "";
          const project = edit(s, (p) => {
            id = nextId("FEAT", p.features.map((f) => f.id), 3);
            p.features.push({
              id, slug: `${id.toLowerCase()}-new-feature`, name: "New feature", status: "Planned", priority: "P2",
              actors: actorsOf(p, touches), touches, story: "", criteria: [], steps: {},
            });
          });
          return {
            ...commit(s, project), sel: id, selection: [], tab: "file", featureEdit: null, featureEditFrom: null, nameFocus: s.nameFocus + 1,
            activity: "features", sidebarOpen: true, featureView: "editor",
            openFolders: withOpen(s.openFolders, ["features"]),
            toast: toast(`Created ${id} going through ${plural("symbol", touches.length)}. Type its name.`, true),
          };
        }),

      addSelectionToFeature: (featureId) =>
        set((s) => {
          const add = touchesFromSelection(s);
          const f = s.project.features.find((x) => x.id === featureId);
          const fresh = add.filter((t) => !f?.touches.includes(t));
          if (!f || !fresh.length) return {};
          const project = edit(s, (p) => {
            const g = p.features.find((x) => x.id === featureId);
            if (!g) return;
            g.touches = [...g.touches, ...fresh];
            g.actors = [...new Set([...g.actors, ...actorsOf(p, fresh)])];
          });
          return { ...commit(s, project), toast: toast(`Added ${plural("symbol", fresh.length)} to ${f.name}.`, true) };
        }),

      setFeatureEdit: (featureEdit, from) =>
        set((s) => {
          if (featureEdit) {
            if (!s.project.features.some((f) => f.id === featureEdit)) return {};
            // Picking happens on the diagram: in the Features section right there, elsewhere in Explorer. From the editor it starts on the system view.
            const system = from === "features" ? s.project.views.find((v) => !v.owner) : undefined;
            const where: Partial<UiState> =
              s.activity === "features" ? { featureView: "diagram", shownFeature: featureEdit } : { activity: workHere(s.activity), overviewFrom: null };
            return {
              ...where, featureEdit, featureEditFrom: from ?? null, sel: featureEdit, selection: [], tab: "file", useCase: null,
              viewId: system?.id ?? s.viewId, lens: "architecture",
            };
          }
          // Done: back to the editor if that is where picking started.
          const back = s.featureEditFrom === "features";
          return { featureEdit: null, featureEditFrom: null, ...(back ? { activity: "features", sidebarOpen: true, featureView: "editor", sel: s.featureEdit } : {}) };
        }),

      setActivity: (activity) =>
        set((s) => {
          if (s.activity === activity) return activity === 'settings' ? {} : { sidebarOpen: !s.sidebarOpen };
          const patch: Partial<UiState> = { activity, sidebarOpen: true, featureEdit: null, featureEditFrom: null };
          // The Overview and Security always show the whole system; Explorer gets its own view back afterwards.
          if (systemWide(activity)) {
            const here = currentView(s);
            const top = here.owner ? (s.project.views.find((v) => !v.owner) ?? here) : here;
            const from = systemWide(s.activity) ? s.overviewFrom : s.viewId;
            return { ...patch, viewId: top.id, overviewFrom: from, useCase: null, ...(systemWide(s.activity) ? { sel: null, selection: [] } : {}) };
          }
          if (systemWide(s.activity) && s.overviewFrom && s.project.views.some((v) => v.id === s.overviewFrom)) {
            return { ...patch, viewId: s.overviewFrom, overviewFrom: null, sel: null, selection: [] };
          }
          return { ...patch, overviewFrom: null };
        }),

      toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),

      setFeatureView: (featureView) => set({ featureView }),
      setFeatureQuery: (featureQuery) => set({ featureQuery }),

      openFeature: (featureId) =>
        set((s) => !isFeatureOrScenario(s.project, featureId) ? {} : ({
          activity: "features", sidebarOpen: true, featureView: "editor", sel: featureId, selection: [], useCase: null,
          featureEdit: null, featureEditFrom: null, openFolders: withOpen(s.openFolders, ["features"]),
        })),

      showFeatureOnDiagram: (featureId, lens = "architecture") =>
        set((s) => {
          if (!isFeatureOrScenario(s.project, featureId)) return {};
          const system = s.project.views.find((v) => !v.owner);
          // From the Features section the diagram opens right there, beside the list of features; so does a sequence,
          // which only the Features section shows.
          const inFeatures = s.activity === "features" || lens === "sequence";
          const where: Partial<UiState> = inFeatures ? { activity: "features", featureView: "diagram", shownFeature: featureId } : { activity: "explorer", overviewFrom: null };
          return {
            ...where, sidebarOpen: true, viewId: system?.id ?? s.viewId, sel: featureId, selection: [], tab: "file",
            featureEdit: null, featureEditFrom: null, lens, seqFeature: scenarioById(s.project, featureId)?.features[0] ?? featureId, useCase: null,
          };
        }),

      // Picking a feature's symbols happens on the drawn diagram, so leaving it ends the picking.
      setLens: (lens) =>
        set((s) => {
          if (lens !== "architecture") return { lens, featureEdit: null, featureEditFrom: null, useCase: null };
          // Back on the drawn diagram: show the view where the selected symbol lives, as selecting it there would.
          const v = currentView(s);
          const el = s.sel ? elementById(s.project, s.sel) : undefined;
          const away = !!el && !v.items.some((i) => i.id === el.id) && v.owner !== el.id;
          return away && el ? { lens, viewId: homeViewId(s.project, el.id, s.viewId), selection: [], useCase: null } : { lens, useCase: null };
        }),
      setSeqFeature: (seqFeature) => set({ seqFeature }),
      setApiQuery: (apiQuery) => set({ apiQuery }),
      setInnerLayout: (innerLayout) => set({ innerLayout, useCase: null }),
      setUcTab: (ucTab) => set({ ucTab }),
      setLayerQuery: (layerQuery) => set({ layerQuery }),
      setLayerModule: (layerModule) => set({ layerModule }),
      setLayerApp: (layerApp) => set({ layerApp }),

      openUseCase: (id) =>
        set((s) => {
          const uc = elementById(s.project, id);
          if (!uc) return {};
          const home = uc.parent ? innerViewOf(s.project, uc.parent) : undefined;
          return {
            useCase: id, ucTab: "sequence", sel: id, selection: [], tab: "file", viewId: home?.id ?? s.viewId, lens: "architecture",
            featureEdit: null, featureEditFrom: null, activity: workHere(s.activity), overviewFrom: null,
            openFolders: withOpen(s.openFolders, foldersFor(s.project, id)),
          };
        }),
      closeUseCase: () => set({ useCase: null }),

      setFlow: (id, flow) =>
        set((s) => {
          let added = 0;
          const project = edit(s, (p) => {
            const e = elementById(p, id);
            if (!e) return;
            if (flow.length) e.flow = flow;
            else delete e.flow;
            for (const st of flow) {
              const a = st.from ? elementById(p, st.from) : undefined;
              const b = st.to ? elementById(p, st.to) : undefined;
              if (!a || !b || a.id === b.id) continue;
              // A step back along an existing line is an answer; it needs no line of its own.
              if (p.relations.some((r) => (r.from === a.id && r.to === b.id) || (r.from === b.id && r.to === a.id))) continue;
              const kind = defaultKind(a.type, b.type);
              p.relations.push({ id: nextId("R", p.relations.map((r) => r.id), 3), from: a.id, to: b.id, kind, ...(ASYNC_KINDS.has(kind) ? { async: true } : {}) });
              added++;
            }
          });
          const note = added ? { toast: toast(added === 1 ? "Added the line this step follows." : `Added ${added} lines these steps follow.`, true) } : {};
          return { ...commit(s, project, `flow:${id}`), ...note };
        }),

      addStep: (featureId, owner) =>
        set((s) =>
          commit(s, edit(s, (p) => {
            const f = p.features.find((x) => x.id === featureId);
            if (!f || !elementById(p, owner)) return;
            f.steps[owner] = [...(f.steps[owner] ?? []), { text: "" }];
            if (!f.touches.includes(owner)) f.touches.push(owner);
          })),
        ),

      setStepLine: (featureId, owner, index, relationId) =>
        set((s) => {
          const r = relationId ? s.project.relations.find((x) => x.id === relationId) : undefined;
          if (relationId && !r) return {};
          return commit(s, edit(s, (p) => {
            const st = p.features.find((f) => f.id === featureId)?.steps[owner]?.[index];
            if (!st) return;
            if (r) Object.assign(st, { from: r.from, to: r.to });
            else {
              delete st.from;
              delete st.to;
            }
          }));
        }),
      setStepEndpoints: (featureId, owner, index, patch) =>
        set((s) => commit(s, edit(s, (p) => {
          const step = p.features.find((f) => f.id === featureId)?.steps[owner]?.[index];
          if (!step) return;
          for (const end of ["from", "to"] as const) if (end in patch) {
            const id = patch[end];
            if (id && elementById(p, id)) step[end] = id;
            else if (!id) delete step[end];
          }
        }))),
      setPanelWidth: (side, width) => set(side === "left" ? { leftWidth: Math.round(width) } : { rightWidth: Math.round(width) }),

      toggleStep: (featureId, owner, relationId) => {
        const current = get();
        const line = current.project.relations.find((r) => r.id === relationId);
        if (!line) return;
        const list = current.project.features.find((f) => f.id === featureId)?.steps[owner] ?? [];
        const at = list.findIndex((st) => st.from === line?.from && st.to === line?.to);
        if (at >= 0 && list[at].text.trim()) return get().askFirst({ title: "Remove this feature step?", intro: "Its description will be removed:", details: [list[at].text], confirm: "Remove", run: () => get().removeStep(featureId, owner, at) });
        set((s) => {
          const r = s.project.relations.find((x) => x.id === relationId);
          if (!r) return {};
          let added = false;
          const project = edit(s, (p) => {
            const f = p.features.find((x) => x.id === featureId);
            if (!f) return;
            const list = f.steps[owner] ?? [];
            const at = list.findIndex((st) => st.from === r.from && st.to === r.to);
            if (at >= 0) list.splice(at, 1);
            else {
              list.push({ from: r.from, to: r.to, text: "" });
              added = true;
            }
            f.steps[owner] = list;
            if (!f.touches.includes(owner)) f.touches.push(owner);
          });
          const line = `${nameOf(s.project, r.from)} → ${nameOf(s.project, r.to)}`;
          return { ...commit(s, project), toast: toast(added ? `Step added: ${line}. Describe it on the right.` : `Step removed: ${line}.`, true) };
        });
      },

      updateStep: (featureId, owner, index, text) =>
        set((s) =>
          commit(s, edit(s, (p) => {
            const st = p.features.find((f) => f.id === featureId)?.steps[owner]?.[index];
            if (st) st.text = text;
          }), `step:${featureId}:${owner}:${index}`),
        ),

      moveStep: (featureId, owner, index, by) =>
        set((s) =>
          commit(s, edit(s, (p) => {
            const list = p.features.find((f) => f.id === featureId)?.steps[owner];
            const to = index + by;
            if (!list || index < 0 || index >= list.length || to < 0 || to >= list.length) return;
            [list[index], list[to]] = [list[to], list[index]];
          })),
        ),

      removeStep: (featureId, owner, index) =>
        set((s) => commit(s, edit(s, (p) => {
          const f = p.features.find((f) => f.id === featureId);
          if (!f || index < 0 || index >= (f.steps[owner]?.length ?? 0)) return;
          f.steps[owner].splice(index, 1);
          if (!f.steps[owner].length) delete f.steps[owner];
        }))),

      updateFeature: (id, patch) =>
        set((s) => patch.phase && !phasesOf(s.project).some((ph) => ph.id === patch.phase) ? {} :
          commit(s, edit(s, (p) => {
            const f = p.features.find((x) => x.id === id);
            if (!f) return;
            Object.assign(f, patch);
            if ("phase" in patch && !patch.phase) delete f.phase;
            if (patch.name !== undefined) f.slug = `${id.toLowerCase()}-${slugify(patch.name)}`;
          }), "phase" in patch ? undefined : `feat:${id}:${Object.keys(patch).join()}`),
        ),

      addPhase: (featureId) => {
        const id = nextPhaseId(get().project);
        set((s) => ({
          ...commit(s, edit(s, (p) => {
            (p.phases ??= []).push({ id, name: "", goal: "", release: false });
            const feature = p.features.find((f) => f.id === featureId);
            if (feature) feature.phase = id;
          })),
          toast: toast(`${phaseLabel({ ...s.project, phases: [...phasesOf(s.project), { id, name: "", goal: "", release: false }] }, id)} added. Give it a name, and put features in it.`, true),
        }));
        return id;
      },
      updatePhase: (id, patch) =>
        set((s) =>
          commit(s, edit(s, (p) => {
            const ph = p.phases?.find((x) => x.id === id);
            if (!ph) return;
            Object.assign(ph, patch);
            if ("target" in patch && !patch.target?.trim()) delete ph.target;
          }), `phase:${id}:${Object.keys(patch).join()}`),
        ),
      movePhase: (id, by) =>
        set((s) =>
          commit(s, edit(s, (p) => {
            const list = p.phases ?? [];
            const i = list.findIndex((x) => x.id === id);
            const j = i + by;
            if (i < 0 || j < 0 || j >= list.length) return;
            [list[i], list[j]] = [list[j], list[i]];
          })),
        ),
      deletePhase: (id) =>
        set((s) => {
          const label = phaseLabel(s.project, id);
          const n = s.project.features.filter((f) => f.phase === id).length;
          return {
            ...commit(s, edit(s, (p) => {
              p.phases = (p.phases ?? []).filter((x) => x.id !== id);
              if (!p.phases.length) delete p.phases;
              for (const f of p.features) if (f.phase === id) delete f.phase;
            })),
            phaseView: s.phaseView === id ? null : s.phaseView,
            toast: toast(`${label} removed${n ? `; its ${n} feature${n === 1 ? " is" : "s are"} now in no phase` : ""}.`, true),
          };
        }),
      setScenarioPhase: (scenarioId, phase) =>
        set((s) => {
          const sc = scenarioById(s.project, scenarioId);
          if (!sc || (phase && !phasesOf(s.project).some((p) => p.id === phase))) return {};
          return {
            ...commit(s, edit(s, (p) => {
              for (const f of p.features) {
                if (!sc.features.includes(f.id)) continue;
                if (phase) f.phase = phase;
                else delete f.phase;
              }
            })),
            toast: toast(`${sc.name}: its ${sc.features.length} feature${sc.features.length === 1 ? " is" : "s are"} now in ${phase ? phaseLabel(s.project, phase) : "no phase"}.`, true),
          };
        }),
      setPhaseView: (phaseView) => set({ phaseView }),
      setBoardBy: (boardBy) => set({ boardBy }),

      deleteFeature: (id) =>
        set((s) => {
          const name = nameOf(s.project, id);
          return {
            ...commit(s, edit(s, (p) => {
              p.features = p.features.filter((f) => f.id !== id);
              // Its scenarios go on without it.
              for (const sc of scenariosOf(p)) sc.features = sc.features.filter((f) => f !== id);
            })),
            sel: s.sel === id ? null : s.sel,
            featureEdit: s.featureEdit === id ? null : s.featureEdit,
            featureEditFrom: s.featureEdit === id ? null : s.featureEditFrom,
            seqFeature: s.seqFeature === id ? null : s.seqFeature,
            ...(s.shownFeature === id ? { shownFeature: null, featureView: s.featureView === "diagram" ? "editor" : s.featureView } : {}),
            toast: toast(`Deleted the feature ${name}.`, true),
          };
        }),

      setCriterion: (id, index, patch) =>
        set((s) =>
          commit(s, edit(s, (p) => { const c = p.features.find((f) => f.id === id)?.criteria[index]; if (c) Object.assign(c, patch); }),
            `crit:${id}:${index}:${Object.keys(patch).join()}`),
        ),
      addCriterion: (id) => set((s) => commit(s, edit(s, (p) => { p.features.find((f) => f.id === id)?.criteria.push({ done: false, text: "" }); }))),
      removeCriterion: (id, index) => set((s) => commit(s, edit(s, (p) => { const list = p.features.find((f) => f.id === id)?.criteria; if (list && index >= 0 && index < list.length) list.splice(index, 1); }))),

      addScenario: (features = []) =>
        set((s) => {
          let id = "";
          const project = edit(s, (p) => {
            const list = scenariosOf(p);
            id = nextId("SCN", list.map((x) => x.id), 3);
            p.scenarios = [...list, { id, slug: `${id.toLowerCase()}-new-business-scenario`, name: "New business scenario", goal: "", outcomes: [], features: [...new Set(features.filter((id) => p.features.some((f) => f.id === id)))] }];
          });
          return {
            ...commit(s, project), sel: id, selection: [], tab: "file", featureEdit: null, featureEditFrom: null, nameFocus: s.nameFocus + 1,
            activity: "features", sidebarOpen: true, featureView: "editor", featureQuery: "", openFolders: withOpen(s.openFolders, ["scenarios"]),
          };
        }),

      updateScenario: (id, patch) =>
        set((s) =>
          commit(s, edit(s, (p) => {
            const sc = scenarioById(p, id);
            if (!sc) return;
            Object.assign(sc, patch);
            if (patch.name !== undefined) sc.slug = `${id.toLowerCase()}-${slugify(patch.name)}`;
          }), `scn:${id}:${Object.keys(patch).join()}`),
        ),

      deleteScenario: (id) =>
        set((s) => {
          const name = nameOf(s.project, id);
          return {
            ...commit(s, edit(s, (p) => {
              p.scenarios = scenariosOf(p).filter((x) => x.id !== id);
              if (!p.scenarios.length) delete p.scenarios;
            })),
            sel: s.sel === id ? null : s.sel,
            ...(s.shownFeature === id ? { shownFeature: null, featureView: s.featureView === "diagram" ? "editor" : s.featureView } : {}),
            toast: toast(`Deleted the business scenario ${name}. Its features are still there.`, true),
          };
        }),

      addToScenario: (scenarioId, featureId, at) =>
        set((s) => {
          const sc = scenarioById(s.project, scenarioId);
          if (!sc || sc.features.includes(featureId) || !s.project.features.some((f) => f.id === featureId)) return {};
          return commit(s, edit(s, (p) => {
            const list = scenarioById(p, scenarioId)?.features;
            if (list) list.splice(at === undefined ? list.length : Math.max(0, Math.min(at, list.length)), 0, featureId);
          }));
        }),

      removeFromScenario: (scenarioId, featureId) =>
        set((s) =>
          commit(s, edit(s, (p) => {
            const sc = scenarioById(p, scenarioId);
            if (sc) sc.features = sc.features.filter((f) => f !== featureId);
          })),
        ),

      moveInScenario: (scenarioId, index, by) =>
        set((s) =>
          commit(s, edit(s, (p) => {
            const list = scenarioById(p, scenarioId)?.features;
            const to = index + by;
            if (!list || index < 0 || index >= list.length || to < 0 || to >= list.length) return;
            [list[index], list[to]] = [list[to], list[index]];
          })),
        ),

      setOutcome: (id, index, patch) =>
        set((s) =>
          commit(s, edit(s, (p) => { const c = scenarioById(p, id)?.outcomes[index]; if (c) Object.assign(c, patch); }),
            `outcome:${id}:${index}:${Object.keys(patch).join()}`),
        ),
      addOutcome: (id) => set((s) => commit(s, edit(s, (p) => { scenarioById(p, id)?.outcomes.push({ done: false, text: "" }); }))),
      removeOutcome: (id, index) => set((s) => commit(s, edit(s, (p) => { const list = scenarioById(p, id)?.outcomes; if (list && index >= 0 && index < list.length) list.splice(index, 1); }))),

      toggleTouch: (featureId, elementId) =>
        set((s) =>
          commit(s, edit(s, (p) => {
            const f = p.features.find((x) => x.id === featureId);
            const el = elementById(p, elementId);
            if (!f || !el) return;
            const has = f.touches.includes(elementId) || (el.type === "actor" && f.actors.includes(elementId));
            f.touches = has ? f.touches.filter((t) => t !== elementId) : [...f.touches, elementId];
            if (el.type === "actor") f.actors = has ? f.actors.filter((id) => id !== elementId) : [...new Set([...f.actors, elementId])];
          })),
        ),
      moveTouch: (featureId, index, by) => set((s) => commit(s, edit(s, (p) => {
        const list = p.features.find((f) => f.id === featureId)?.touches;
        const to = index + by;
        if (!list || index < 0 || index >= list.length || to < 0 || to >= list.length) return;
        [list[index], list[to]] = [list[to], list[index]];
      }))),

      // Only for the sample: a project in a folder would save the sample over its own files.
      resetSample: () =>
        set((s) => s.source ? {} : ({
          ...commit(s, structuredClone(sampleProject)),
          viewId: "overview", sel: null, selection: [], tab: "file", openFolders: initial.openFolders, fitNonce: s.fitNonce + 1,
          toast: toast("Sample project restored.", true),
        })),

      arrangeView: () =>
        set((s) => {
          const view = currentView(s);
          const owner = view.owner ? elementById(s.project, view.owner) : undefined;
          if (!owner) {
            if (!view.items.length) return { toast: toast("There is nothing on this diagram to arrange yet.") };
            const project = edit(s, (p) => {
              const v = p.views.find((x) => x.id === view.id);
              if (v) arrangeSystem(p, v);
            });
            return {
              ...commit(s, project), fitNonce: s.fitNonce + 1,
              toast: toast("Arranged the diagram: the backend down the middle, what calls in on the left, what it keeps on the right, outside systems above and below. Undo puts it back.", true),
            };
          }
          const project = edit(s, (p) => {
            const v = p.views.find((x) => x.id === view.id);
            if (v) arrangeInner(p, v);
          });
          const layers = layersOf(owner.type);
          const split = apiSplit(project, owner.id);
          const how = !layers ? "in columns."
            : layers.some((l) => l.id === "ui") ? "by layer: the screens people open first on the left, then the screens and components they lead to."
            : split ? `by layer, each app's endpoints together: ${split.apps.map((a) => a.name).join(", ")}.`
            : "by layer.";
          return { ...commit(s, project), selection: [], fitNonce: s.fitNonce + 1, toast: toast(`Arranged the inside of ${owner.name} ${how}`, true) };
        }),

      // Not an edit, so it is allowed in View only too.
      loadProject: (project, source) =>
        api.setState({
          project, source, folderSnapshot: null, dirty: false, viewId: (project.views.find((v) => !v.owner) ?? project.views[0]).id,
          sel: null, selection: [], past: [], future: [], lastEdit: { key: "", at: 0 }, tab: "file",
          featureEdit: null, featureEditFrom: null, featureView: "editor", featureQuery: "", shownFeature: null, seqFeature: null,
          useCase: null, lens: "architecture", innerLayout: "auto", layerQuery: "", layerModule: null, layerApp: null, phaseView: null, apiQuery: "",
          aiImport: null, aiBaseline: null, aiApplied: null, aiStep: 1, pendingDelete: null, projectDialog: null, clipboard: null,
          agentAsk: { ...api.getState().agentAsk, target: null, folder: "" },
          activity: "explorer", overviewFrom: null, sidebarOpen: true, openFolders: [...initial.openFolders],
          markdownPath: null, markdownDrafts: {}, markdownMode: "read",
          toast: toast(source ? `Opened ${project.name}, saved in the folder ${source.folder}.` : `Opened ${project.name}.`),
        }),

      setProjectDialog: (projectDialog) => set({ projectDialog }),

      updateProjectInfo: (patch) =>
        set((s) => {
          const { name, ...info } = patch;
          const project = edit(s, (p) => {
            if (name !== undefined) p.name = name;
            if (Object.keys(info).length) p.info = { description: "", kind: "", stack: "", created: new Date().toISOString().slice(0, 10), ...p.info, ...info };
          });
          return commit(s, project, `info:${Object.keys(patch).join()}`);
        }),

      setAiAsk: (patch) => set((s) => ({ aiAsk: { ...s.aiAsk, ...patch } })),
      setAiImport: (aiImport) => set({ aiImport: aiImport ? { ...aiImport, at: aiImport.at ?? Date.now() } : null, aiApplied: null, ...(aiImport ? { aiStep: 3 as const } : {}) }),

      applyFolderProject: (project) => set((s) => ({
        ...commit(s, structuredClone(project)),
        viewId: project.views.some((v) => v.id === s.viewId) ? s.viewId : project.views[0].id,
        sel: s.sel && knownId(project, s.sel) ? s.sel : null,
        selection: s.selection.filter((id) => !!elementById(project, id)),
      })),

      applyImport: (project, summary) =>
        set((s) => {
          const view = project.views.find((v) => v.id === s.viewId) ?? project.views.find((v) => !v.owner) ?? project.views[0];
          const exists = (id: string) => knownId(project, id);
          return {
            ...commit(s, project), viewId: view.id, sel: s.sel && exists(s.sel) ? s.sel : null, selection: [],
            featureEdit: null, featureEditFrom: null, aiImport: null, aiApplied: summary, toast: toast(summary, true),
          };
        }),

      setSecPage: (secPage, secFocus = null) => set({ secPage, secFocus }),

      setTheme: (theme) => set({ theme }),

      setBuild: (ids, status, inside = false) =>
        set((s) => {
          let n = 0;
          const project = edit(s, (p) => {
            const all = new Set(ids);
            if (inside) {
              const walk = (owner: string) => p.elements.forEach((e) => e.parent === owner && (all.add(e.id), walk(e.id)));
              ids.forEach(walk);
            }
            for (const e of p.elements) {
              if (!all.has(e.id) || !isBuildable(e.type) || (e.build ?? "planned") === status) continue;
              if (status === "planned") delete e.build;
              else e.build = status;
              n++;
            }
          });
          if (!n) return {};
          const word = { planned: "planned, not built yet", building: "being built", done: "built" }[status];
          const what = ids.length === 1 && n === 1 ? nameOf(project, ids[0]) : plural("part", n);
          return { ...commit(s, project), toast: toast(`Marked ${what} as ${word}.`, true) };
        }),

      setCode: (id, code) =>
        set((s) =>
          commit(s, editElement(s, id, (e) => {
            if (code.trim()) e.code = code;
            else delete e.code;
          }), `code:${id}`),
        ),

      keepInPlan: (ids) =>
        set((s) => {
          const keep = new Set(ids);
          const project = edit(s, (p) => {
            for (const x of [...p.elements, ...p.features]) if (keep.has(x.id)) delete x.unplanned;
          });
          const what = ids.length === 1 ? nameOf(s.project, ids[0]) : plural("item", ids.length);
          return { ...commit(s, project), toast: toast(`Kept ${what} in the plan.`, true) };
        }),

      setBuildPage: (buildPage) => set({ buildPage }),
      setAiTools: (aiTools) =>
        set((s) => ({
          aiTools,
          ...(s.activity === "ai" && !aiTools ? { activity: "explorer" as Activity } : {}),
          toast: toast(aiTools ? "AI features are shown." : "AI features are hidden: no AI section and no prompts for AI. Turn them on again in Settings."),
        })),
      setAiMode: (aiMode) => set((s) => s.aiMode === aiMode ? {} : { aiMode, aiStep: s.aiImport && aiMode === "chat" ? 3 : 1 }),
      setAgentAsk: (patch) => set((s) => ({ agentAsk: { ...s.agentAsk, ...patch } })),

      editSecurity: (change, key = "", note) =>
        set((s) => {
          const project = edit(s, (p) => change(ensureSecurity(p), p));
          return { ...commit(s, project, key ? `sec:${key}` : ""), ...(note ? { toast: toast(note, true) } : {}) };
        }),

      setField: (id, key, value, drop = false) =>
        set((s) =>
          commit(s, edit(s, (p) => {
            const e = elementById(p, id);
            if (!e) return;
            const i = e.props.findIndex(([k]) => k.trim().toLowerCase() === key.toLowerCase());
            if (i >= 0 && drop && !value.trim()) e.props.splice(i, 1);
            else if (i >= 0) e.props[i] = [e.props[i][0], value];
            else if (value.trim()) e.props.push([key, value]);
          }), `field:${id}:${key}`),
        ),

      setFields: (changes) =>
        set((s) =>
          commit(s, edit(s, (p) => {
            for (const { id, key, value } of changes) {
              const e = elementById(p, id);
              if (!e) continue;
              const i = e.props.findIndex(([k]) => k.trim().toLowerCase() === key.toLowerCase());
              if (i >= 0) e.props[i] = [e.props[i][0], value];
              else if (value.trim()) e.props.push([key, value]);
            }
          })),
        ),

      setColumnMark: (entityId, column, mark, on) =>
        set((s) => {
          const el = elementById(s.project, entityId);
          const table = el?.parent ? tablesOf(s.project, el.parent).find((t) => t.key === entityId) : undefined;
          if (!el || !table) return {};
          const rows = columnRows(table).map((r) => (r.name === column ? { ...r, rules: withMark(r.rules, mark, on) } : r));
          return commit(s, edit(s, (p) => {
            const e = elementById(p, entityId);
            if (e) e.body = withColumns(e.body, rows);
          }));
        }),

      showInExplorer: (id) =>
        set((s) => {
          const p = s.project;
          const rel = p.relations.find((r) => r.id === id);
          const viewId = rel ? relationViewId(p, rel, s.viewId) : elementById(p, id) ? homeViewId(p, id, s.viewId) : s.viewId;
          const onView = p.views.find((v) => v.id === viewId)?.items.some((i) => i.id === id);
          return {
            activity: "explorer", sidebarOpen: true, overviewFrom: null, lens: "architecture", useCase: null, featureEdit: null, featureEditFrom: null,
            viewId, sel: id, selection: onView ? [id] : [], tab: "file", rightOpen: true,
            layerQuery: "", layerModule: null, layerApp: null, apiQuery: "", openFolders: withOpen(s.openFolders, foldersFor(p, id)),
          };
        }),

      openSecurity: (secPage, secFocus = null) => {
        if (get().activity !== "security") get().setActivity("security");
        set({ secPage, secFocus, sidebarOpen: true });
      },

      addSecurityPart: (type, near) => {
        const s = get();
        const system = s.project.views.find((v) => !v.owner);
        if (!system) return "";
        const anchor = near ?? "";
        let id = "";
        const names = { waf: "Web firewall", secrets: "Secrets vault", identity: "Identity provider" };
        const project = edit(s, (p) => {
          const v = p.views.find((x) => x.id === system.id);
          if (!v) return;
          // Next to what it belongs with: the firewall before the way in, the vault by the data, sign-in by the services.
          const at = v.items.find((i) => i.id === anchor) ??
            (type === "secrets" ? v.items.find((i) => isDataStore(elementById(p, i.id)?.type ?? "note")) : v.items.find((i) => elementById(p, i.id)?.type === "service"));
          id = createElement(p, type, undefined, v, freeSpot(p, v, at, type === "waf" ? "left" : "below", type), names[type]);
          if (type === "waf" && anchor && elementById(p, anchor)) {
            p.relations.push({ id: nextId("R", p.relations.map((r) => r.id), 3), from: id, to: anchor, kind: "routes", auth: "HTTPS" });
            const w = elementById(p, id);
            if (w) w.props = w.props.map(([k, x]) => [k, k === "protects" ? nameOf(p, anchor) : x]);
          }
        });
        const label = type === "waf" && anchor ? `${names.waf} in front of ${nameOf(s.project, anchor)}` : names[type];
        set({ ...commit(s, project), sel: id, selection: [id], toast: toast(`Added ${label} to the system diagram. Rename it in Explorer if you like.`, true) });
        return id;
      },

      makeTable: (dbId, name, columns) =>
        set((s) => {
          const db = elementById(s.project, dbId);
          if (!db) return {};
          const project = edit(s, (p) => {
            const id = createElement(p, "entity", dbId, p.views.find((v) => v.owner === dbId), "auto", name);
            const t = elementById(p, id);
            if (t) t.body = withColumns(t.body, columns.map((c) => ({ name: c, type: "", rules: c === "id" ? "primary key" : "" })));
          });
          return { ...commit(s, project), toast: toast(`${name} is a table of ${db.name} now: mark its columns here, and give them types in its ER diagram.`, true) };
        }),

      setViewOnly: (viewOnly) =>
        set({
          viewOnly, featureEdit: null, featureEditFrom: null, libraryOpen: false, pendingDelete: null,
          toast: toast(viewOnly ? "View only: you can look around, open and select, but nothing changes." : "Editing is on again."),
        }),
      };
    },
    {
      name: "nex6one-planner/project",
      version: 1,
      storage: lazyStorage(validateWindowSnapshot),
      partialize: (s) => ({
        project: s.project, source: s.source, folderSnapshot: s.folderSnapshot, dirty: s.dirty, viewOnly: s.viewOnly, recent: s.recent, pinned: s.pinned, tool: s.tool,
        leftWidth: s.leftWidth, rightWidth: s.rightWidth, activity: s.activity, sidebarOpen: s.sidebarOpen,
        markdownPath: s.markdownPath, markdownDrafts: s.markdownDrafts, markdownMode: s.markdownMode,
        featureView: s.featureView, shownFeature: s.shownFeature, viewId: s.viewId, sel: s.sel, aiAsk: s.aiAsk, lens: s.lens,
        innerLayout: s.innerLayout, useCase: s.useCase, ucTab: s.ucTab, overviewFrom: s.overviewFrom, secPage: s.secPage, theme: s.theme,
        buildPage: s.buildPage, aiTools: s.aiTools, aiMode: s.aiMode, aiStep: s.aiStep, agentAsk: s.agentAsk, ctxView: s.ctxView, aiBaseline: s.aiBaseline, aiImport: s.aiImport, previousWindowProject: s.previousWindowProject,
        rightOpen: s.rightOpen, minimap: s.minimap, snap: s.snap, treeNames: s.treeNames, featureGroup: s.featureGroup, boardBy: s.boardBy,
        notesRaw: s.notesRaw, threatView: s.threatView, secSideWidth: s.secSideWidth,
      }),
      // Reopen where the user left off, but not on a view or file the project no longer has.
      merge: (saved, current) => {
        const persisted = Object.fromEntries(Object.entries((saved ?? {}) as Partial<UiState>).filter(([key]) => Object.hasOwn(current, key) && typeof current[key as keyof typeof current] !== 'function'));
        const s = { ...current, ...persisted } as typeof current;
        if (s.folderSnapshot?.id !== s.source?.id) s.folderSnapshot = null;
        // Settings saved by an older version lack the newer ones: those start as they do for everyone.
        s.aiAsk = { ...defaultAsk(), ...(saved as Partial<UiState> | undefined)?.aiAsk };
        s.agentAsk = { ...current.agentAsk, ...(saved as Partial<UiState> | undefined)?.agentAsk };
        if (!(saved as Partial<UiState> | undefined)?.aiStep || ![1, 2, 3].includes(s.aiStep)) s.aiStep = s.aiImport ? 3 : 1;
        if (!["scenario", "status", "phase"].includes(s.featureGroup)) s.featureGroup = "scenario";
        if (!["explorer", "search", "overview", "features", "security", "build", "ai", "markdown", "settings"].includes(s.activity)) s.activity = "explorer";
        if (s.activity === "ai" && !s.aiTools) s.activity = "explorer";
        const p = s.project;
        if (!p.views.some((v) => v.id === s.viewId)) s.viewId = p.views[0]?.id ?? current.viewId;
        if (s.sel && !knownId(p, s.sel)) s.sel = null;
        if (s.useCase && !elementById(p, s.useCase)) s.useCase = null;
        if (!isFeatureOrScenario(p, s.shownFeature)) {
          s.shownFeature = null;
          if (s.featureView === "diagram") s.featureView = "editor";
        }
        const view = p.views.find((v) => v.id === s.viewId);
        s.selection = s.sel && view?.items.some((i) => i.id === s.sel) ? [s.sel] : [];
        s.openFolders = s.sel ? withOpen(s.openFolders, foldersFor(p, s.sel)) : s.openFolders;
        return s;
      },
    },
  ),
);
