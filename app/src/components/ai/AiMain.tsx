import { useEffect, useMemo, useRef, useState } from "react";
import { answerFiles } from "../../model/answerFiles";
import { captureBaseline, combineAnswerFiles, prepareAnswer, textBytes, validateBundle } from "../../model/aiExchange";
import { focusedProject } from "../../model/aiScope";
import { plural } from "../../model/catalog";
import { normalizeFiles, projectFiles, readPlanFiles, type PlanFiles } from "../../model/files";
import {
  ALL_SCOPES, buildPrompt, chatFolder, chatZipName, DEPTHS, focusOptions, GUIDE_ZIP, SCOPES, securityAsk, threatAsk, type AiAsk, type AiDepth, type AiScope, type PromptFolder,
} from "../../model/aiPrompt";
import { isDataStore } from "../../model/data";
import { teamNotes } from "../../model/folderTree";
import { GAP_AREAS, planGaps } from "../../model/gaps";
import { planImport, type Entry, type ImportMode } from "../../model/importPlan";
import { layersOf } from "../../model/layers";
import { elementById, featurePath, filePath, scenarioPath } from "../../model/paths";
import { scenariosOf } from "../../model/scenarios";
import { guideFiles, SKILL_NAME, skillFiles } from "../../model/skill";
import type { Project } from "../../model/types";
import { createFromAnswer, finishExternalReview, restoreWindowProject, reviewExternalChanges, saveManually, useExternalReview, useFolderFiles } from "../../storage/projects";
import { useEditing, useStore, type AiImport } from "../../store/useStore";
import { Icon, type IconName } from "../Icon";
import { SizeSelect } from "../projects/SizeSelect";
import { Toast } from "../Toast";
import { AgentPage } from "./AgentPage";
import { download, readPicked, zipFolder } from "./zip";

const today = () => new Date().toISOString().slice(0, 10);

/**
 * The AI section, two ways, with any AI: in a chat, hand it the project (with the guide to its files) and a prompt, and
 * bring back what it writes; or let a coding agent work in the plan's folder inside the code. No AI is called from here.
 */
export function AiMain() {
  const mode = useStore((s) => s.aiMode);
  const step = useStore((s) => s.aiStep);
  const setAiMode = useStore((s) => s.setAiMode);
  return (
    <div className="features-main">
      <div className="fe-scroll">
        <div className="fe-page ai-page">
          <header className="ai-head">
            <h1>
              <Icon name="sparkle" size={22} /> Plan with AI
            </h1>
            <p>
              Prepare a request for your AI, then review its changes here. No AI account or key is needed in this app.
            </p>
            <div className="ai-ways" role="radiogroup" aria-label="How you use AI">
              <button type="button" role="radio" aria-checked={mode === "chat"} className={`ai-way${mode === "chat" ? " on" : ""}`} onClick={() => setAiMode("chat")}>
                <span className="ai-way-ic">
                  <Icon name="chat" size={17} />
                </span>
                <span className="ai-way-text">
                  <b>AI chat</b>
                  <small>Share files and bring the answer back</small>
                </span>
              </button>
              <button type="button" role="radio" aria-checked={mode === "agent"} className={`ai-way${mode === "agent" ? " on" : ""}`} onClick={() => setAiMode("agent")}>
                <span className="ai-way-ic">
                  <Icon name="code" size={17} />
                </span>
                <span className="ai-way-text">
                  <b>Coding agent</b>
                  <small>Work with files in your code folder</small>
                </span>
              </button>
            </div>
          </header>
          <ExternalChanges />
          <PreviousWindowProject />
          <StepTabs mode={mode} step={step} />
          {mode === "agent" ? (
            <AgentPage />
          ) : (
            <>
              {step === 1 && <WantStep n={1} />}
              {step === 2 && <><GiveStep /><ChatTips /></>}
              {step === 3 && <BringBackStep />}
              <StepActions step={step} mode="chat" />
            </>
          )}
        </div>
      </div>
      <Toast />
    </div>
  );
}

export const AI_STEPS = { chat: ["Request", "Send to AI", "Review answer"], agent: ["Connect folder", "Choose task", "See updates"] };

export function goAiStep(step: 1 | 2 | 3) {
  useStore.setState({ aiStep: step });
  document.querySelector(".ai-page")?.closest(".fe-scroll")?.scrollTo({ top: 0, behavior: "smooth" });
}

function StepTabs({ mode, step }: { mode: "chat" | "agent"; step: 1 | 2 | 3 }) {
  const pending = useStore((s) => !!s.aiImport);
  return <nav className="ai-progress" aria-label="AI workflow">{AI_STEPS[mode].map((label, i) => <button type="button" key={label} className={step === i + 1 ? "on" : ""} aria-current={step === i + 1 ? "step" : undefined} onClick={() => goAiStep((i + 1) as 1 | 2 | 3)}><span className="fe-n">{i + 1}</span><span>{label}</span>{mode === "chat" && i === 2 && pending && <span className="ai-pending" aria-label="Answer ready for review" />}</button>)}</nav>;
}

export function StepActions({ step, mode, ready = true }: { step: 1 | 2 | 3; mode: "chat" | "agent"; ready?: boolean }) {
  const ask = useStore((s) => s.aiAsk);
  const allowed = ready && !(mode === "chat" && step === 1 && !ask.text.trim());
  return <div className="ai-navigation">
    {step > 1 && <button type="button" className="btn ghost" onClick={() => goAiStep((step - 1) as 1 | 2)}>Back</button>}
    {step < 3 && <button type="button" className="btn primary" disabled={!allowed} onClick={() => goAiStep((step + 1) as 2 | 3)}>{mode === "chat" ? step === 1 ? "Next: prepare files and prompt" : "I have an answer to review" : step === 1 ? "Next: choose a task" : "See folder updates"}</button>}
    {step === 3 && <button type="button" className="btn ghost" onClick={() => goAiStep(1)}>Start another request</button>}
  </div>;
}

/** Open the AI section with this request written, at the step with its prompt (for a coding agent, its planning job). */
export function askAi(ask: Partial<AiAsk>) {
  const s = useStore.getState();
  s.setAiAsk(ask);
  if (s.aiMode === "agent") s.setAgentAsk({ job: "plan", target: null });
  s.setActivity("ai");
  goAiStep(s.aiMode === "agent" ? 2 : 1);
}

/**
 * What the project's folder adds for an AI: the team's notes in it (a PRD, meeting notes), and the plan files the
 * planner could not read, with their text. Nothing when the project is kept in this window only.
 */
export function useFolderNotes(): Required<Pick<PromptFolder, "notes" | "unread">> & { files: PlanFiles } {
  const source = useStore((s) => s.source);
  const project = useStore((s) => s.project);
  const disk = useFolderFiles((s) => s.files);
  const unreadList = useFolderFiles((s) => s.unread);
  return useMemo(() => {
    if (!source) return { notes: [], unread: [], files: {} };
    const unread = unreadList.filter((path) => disk[path] !== undefined).sort((a, b) => a.localeCompare(b));
    const notes = teamNotes(project, disk, unread);
    return { notes, unread, files: Object.fromEntries([...notes, ...unread].map((path) => [path, disk[path]])) };
  }, [source, project, disk, unreadList]);
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    try {
      area.value = text;
      document.body.appendChild(area);
      area.select();
      return document.execCommand("copy");
    } catch { return false; }
    finally { area.remove(); }
  }
}

/** Copied for a moment after a click. */
export function useCopied(): [boolean, (text: string) => Promise<void>] {
  const [copied, setCopied] = useState(false);
  const copy = async (text: string) => {
    if (!(await copyText(text))) {
      setCopied(false);
      useStore.getState().showToast("Copy failed. Open the prompt or note below and select its text to copy manually.");
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  return [copied, copy];
}

/** A prompt with its copy button, and the text itself folded away until asked for. */
export function PromptBox({ prompt, label = "Copy the prompt" }: { prompt: string; label?: string }) {
  const [copied, copy] = useCopied();
  return (
    <div className="ai-promptbox">
      <button type="button" className="btn primary" onClick={() => void copy(prompt)}>
        <Icon name={copied ? "check" : "copy"} size={14} /> {copied ? "Copied" : label}
      </button>
      <details className="ai-see">
        <summary>See the prompt</summary>
        <textarea className="story mono" rows={10} value={prompt} readOnly aria-label="Prompt for manual copying" onFocus={(e) => e.currentTarget.select()} />
      </details>
    </div>
  );
}

/**
 * What the AI should plan: change this plan or start a new one, the quick starts, the request, and more choices folded
 * away (focus, size, kinds of parts, how much, what to fix). With `folder`, for a coding agent there, with its prompt.
 */
export function WantStep({ n, folder, embedded = false }: { n: number; folder?: string; embedded?: boolean }) {
  const ask = useStore((s) => s.aiAsk);
  const project = useStore((s) => s.project);
  const sel = useStore((s) => s.sel);
  const setAiAsk = useStore((s) => s.setAiAsk);
  const editing = useEditing();
  const gaps = useMemo(() => planGaps(project), [project]);
  const extra = gaps.filter((g) => g.area === "practical");
  const security = gaps.filter((g) => g.area === "security");
  const missing = gaps.length - extra.length;
  const focuses = useMemo(() => focusOptions(project), [project]);
  const { notes, unread } = useFolderNotes();
  const change = ask.mode === "change";

  // Quick starts fill in the request, what to plan and the focus; everything stays editable after.
  const focusable = new Set(focuses.flatMap((g) => g.items.map((i) => i.id)));
  const insideTarget = () => {
    if (ask.focus && elementById(project, ask.focus)) return ask.focus;
    if (sel && focusable.has(sel) && elementById(project, sel)) return sel;
    const empty = gaps.find((g) => g.area === "inside");
    return empty?.id ?? focuses.find((g) => g.group !== "Features" && g.group !== "Business scenarios")?.items[0]?.id ?? null;
  };
  const starts: { id: string; icon: IconName; label: string; title: string; run: () => void }[] = [
    {
      id: "complete", icon: "edit", label: "Complete my draft",
      title: "You drew the start: the AI keeps what you drew and plans the rest around it",
      run: () =>
        setAiAsk({
          text: "I drew the start of this plan myself. Keep everything I drew as it is (names, IDs, lines and fields) and complete the plan around it: the parts it still needs, the inside of the main services, apps and databases, the flows, the tables, and the features with their steps grouped into business scenarios. Tell me what you added.",
          focus: null, gaps: true, scope: [...ALL_SCOPES],
        }),
    },
    {
      id: "gaps", icon: "warn", label: `Fill the gaps (${missing})`,
          title: "Hand the AI what the plan is missing (under More options)",
      run: () => setAiAsk({ text: "Fill in what the plan is missing, listed below. Keep what is already there.", gaps: true, focus: null, scope: [...ALL_SCOPES] }),
    },
    {
      id: "practical", icon: "check", label: extra.length ? `Make it practical (${extra.length})` : "Make it practical",
      title: "Merge what does not need to be apart, drop what no use case needs, add what a real system needs",
      run: () =>
        setAiAsk({
          text: "Make the design practical for its size, the way a real team would build and run it: merge databases that do not need to be apart into one (a schema per area), merge services that do not need to be apart, drop queues, caches and stores no use case needs, and add what a real system needs but the plan lacks. Keep the IDs of what stays, and list what you merged, moved or dropped, and why.",
          focus: null, gaps: true, scope: [...ALL_SCOPES],
        }),
    },
    {
      id: "inside", icon: "layers", label: "Plan the inside of a part",
      title: "A service's endpoints, use cases and adapters; an app's screens and components; a database's tables",
      run: () => {
        const id = insideTarget();
        const el = id ? elementById(project, id) : undefined;
        if (!el) return;
        const scope: AiScope[] = isDataStore(el.type) ? ["tables"] : layersOf(el.type)?.[0]?.id === "ui" ? ["screens", "flows"] : ["inside", "flows", "tables"];
        setAiAsk({ text: `Plan the inside of ${el.name} in full.`, focus: el.id, scope, gaps: false, depth: "all" });
      },
    },
    {
      id: "feature", icon: "feature", label: "Add a feature",
      title: "A new feature with what it needs",
      run: () =>
        setAiAsk({
          text: "Add a feature: [what someone can do, and why]. Add the endpoints, use cases, screens and tables it needs, and its steps, and put it in the business scenario it belongs to.",
          focus: null, gaps: false, scope: [...ALL_SCOPES],
        }),
    },
    {
      id: "scenario", icon: "scenario", label: "Add a business scenario",
      title: "What the business needs to happen from start to end, with its goal, outcomes and features in order",
      run: () =>
        setAiAsk({
          text: "Add a business scenario: [what the business needs to happen, from start to end]. Write its goal and the outcomes that show it works, and list its features in the order they happen: the ones the plan already has, and new ones with their steps and the parts they need.",
          focus: null, gaps: false, scope: [...ALL_SCOPES],
        }),
    },
    {
      id: "phases", icon: "flag", label: "Plan the phases",
      title: "Split the work into phases: an MVP people can use first, then what comes after",
      run: () =>
        setAiAsk({
          text: "Split the plan into phases the product is built and shipped in. Phase 1 is the smallest product people can use: a release that completes at least one business scenario from start to end. Then the phases after it, each with a name, a goal, whether it is a release, and a target date if you can say one. Put every feature in its phase, keep each scenario's order (no feature in an earlier phase than one it follows), and add the features a phase still needs.",
          focus: null, gaps: false, scope: ["features"],
        }),
    },
    {
      id: "security", icon: "shield", label: security.length ? `Review security (${security.length})` : "Review security",
      title: "Who may call what, sign-in, what protects the lines between zones, sensitive data, keys and threats",
      run: () => setAiAsk(securityAsk()),
    },
    {
      id: "threats", icon: "policy", label: "Write the threat model",
      title: "STRIDE threats for each part and each line across a trust zone, with what stops them, and the protections the plan has written where the app reads them",
      run: () => setAiAsk(threatAsk()),
    },
    {
      id: "review", icon: "search", label: "Review the plan",
      title: "Risks, missing parts and things that do not fit, fixed where the AI can",
      run: () =>
        setAiAsk({
          text: "Review the plan as a senior software architect: find risks, missing parts and things that do not fit together. Fix what you can and list the rest with IDs.",
          focus: null, gaps: true, scope: [...ALL_SCOPES],
        }),
    },
  ];
  const toggleScope = (id: AiScope) => setAiAsk({ scope: ask.scope.includes(id) ? ask.scope.filter((s) => s !== id) : ALL_SCOPES.filter((s) => s === id || ask.scope.includes(s)) });

  // The choices in one line, so they can stay folded away.
  const focusName = ask.focus ? focuses.flatMap((g) => g.items).find((i) => i.id === ask.focus)?.label.split(" · ")[0] : null;
  const sizeText = (change ? project.info?.size : ask.size)?.split(":")[0]?.trim() || "size not set";
  const summary = [
    change ? (focusName ? `Focus: ${focusName}` : "The whole plan") : null,
    sizeText,
    ask.scope.length === ALL_SCOPES.length ? "every kind of part" : `${ask.scope.length} of ${ALL_SCOPES.length} kinds of part`,
    DEPTHS[ask.depth].label.toLowerCase(),
    change && ask.gaps && gaps.length ? `${plural("thing", gaps.length)} to fix` : null,
  ].filter(Boolean).join(" · ");

  return (
    <section className={embedded ? "ai-plan-request" : "fe-section"} id={embedded ? "ai-plan-request" : `ai-step-${n}`}>
      {!embedded && <h3><span className="fe-n">{n}</span> What would you like the AI to do?</h3>}
      <div className="seg" role="radiogroup" aria-label="What the AI should do">
        {(["change", "new"] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={ask.mode === m} className={ask.mode === m ? "on" : ""} onClick={() => setAiAsk({ mode: m })}>
            {m === "change" ? "Change this plan" : "Start a new plan"}
          </button>
        ))}
      </div>
      {change && (
        <div className="ai-starts" aria-label="Quick starts">
          {starts.filter((s) => ["complete", "feature", "security"].includes(s.id)).map((s) => (
            <button key={s.id} type="button" className="ai-start" title={s.title} disabled={s.id === "gaps" && !missing} onClick={s.run}>
              <Icon name={s.icon} size={13} /> {s.label}
            </button>
          ))}
          <details className="ai-suggestions"><summary>More ideas</summary><div className="ai-starts">{starts.filter((s) => !["complete", "feature", "security"].includes(s.id)).map((s) => <button key={s.id} type="button" className="ai-start" title={s.title} disabled={s.id === "gaps" && !missing} onClick={s.run}><Icon name={s.icon} size={13} />{s.label}</button>)}</div></details>
        </div>
      )}
      <textarea
        id="ai-ask"
        className="story"
        rows={4}
        value={ask.text}
        aria-label={change ? "What should the AI change or add?" : "What do you want to build?"}
        onChange={(e) => setAiAsk({ text: e.target.value })}
        placeholder={
          change
            ? "What should the AI change or add? e.g. Add a knowledge base: agents write articles, and requesters see matching articles before they open a ticket."
            : "What do you want to build? e.g. A booking app for a pet clinic: owners book visits online, vets see their day, reception takes payments."
        }
      />

      <details className="ai-more">
        <summary>
          <Icon name="caret" size={12} /> More options <span className="ai-more-sum">{summary}</span>
        </summary>
        <div className="ai-options">
          {change && (
            <label className="ai-opt">
              <span className="ai-opt-label">Focus</span>
              <select value={ask.focus ?? ""} onChange={(e) => setAiAsk({ focus: e.target.value || null })} aria-label="Focus">
                <option value="">The whole plan</option>
                {focuses.map((g) => (
                  <optgroup key={g.group} label={g.group}>
                    {g.items.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          )}
          <label className="ai-opt">
            <span className="ai-opt-label">Size</span>
            <SizeSelect
              value={change ? (project.info?.size ?? "") : ask.size}
              disabled={change && !editing}
              empty="Not set: planned as small"
              onChange={(size) => (change ? useStore.getState().updateProjectInfo({ size }) : setAiAsk({ size }))}
            />
          </label>
          <div className="ai-opt">
            <span className="ai-opt-label">What to plan</span>
            <div className="ai-scopes" role="group" aria-label="What to plan">
              {SCOPES.map((s) => (
                <button key={s.id} type="button" aria-pressed={ask.scope.includes(s.id)} className={ask.scope.includes(s.id) ? "on" : ""} title={s.says} onClick={() => toggleScope(s.id)}>
                  {ask.scope.includes(s.id) && <Icon name="check" size={11} />} {s.label}
                </button>
              ))}
            </div>
          </div>
          <div className="ai-opt">
            <span className="ai-opt-label">How much</span>
            <div className="seg" role="radiogroup" aria-label="How much">
              {(Object.keys(DEPTHS) as AiDepth[]).map((d) => (
                <button key={d} type="button" role="radio" aria-checked={ask.depth === d} className={ask.depth === d ? "on" : ""} title={DEPTHS[d].says} onClick={() => setAiAsk({ depth: d })}>
                  {DEPTHS[d].label}
                </button>
              ))}
            </div>
          </div>
          {change && (
            <div className="ai-opt">
              <span className="ai-opt-label">What to fix</span>
              <div className="ai-fix">
                <label className="ai-check">
                  <input type="checkbox" checked={ask.gaps} disabled={!gaps.length} onChange={(e) => setAiAsk({ gaps: e.target.checked })} />
                  {gaps.length ? `Tell it the ${plural("thing", gaps.length)} the app found to fix` : "The app found nothing to fix"}
                </label>
                {gaps.length > 0 && (
                  <details className="ai-gaps">
                    <summary>See them</summary>
                    {GAP_AREAS.map((a) => {
                      const list = gaps.filter((g) => g.area === a.id);
                      return list.length ? (
                        <div key={a.id} className="ai-gap-group">
                          <h6>
                            {a.label} <span className="cnt">{list.length}</span>
                          </h6>
                          <ul>
                            {list.map((g, i) => (
                              <li key={`${g.id}-${i}`}>{g.text}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null;
                    })}
                  </details>
                )}
              </div>
            </div>
          )}
        </div>
      </details>
      {folder && (
        <>
          <PromptBox prompt={buildPrompt(ask, project, { folder, notes, unread })} />
          <p className="ai-note">Paste it to your agent, working in the code's folder. The app loads what it saves in {folder} as it works.</p>
        </>
      )}
    </section>
  );
}

/** Step 2: the project (with the guide to its files) for the AI to read, and the prompt. */
function GiveStep() {
  const ask = useStore((s) => s.aiAsk);
  const project = useStore((s) => s.project);
  const showToast = useStore((s) => s.showToast);
  const [copied, copy] = useCopied();
  const [focused, setFocused] = useState(true);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [extras, setExtras] = useState<string[]>([]);
  const folderNotes = useFolderNotes();
  const change = ask.mode === "change";
  const useFocus = change && !!ask.focus && focused;
  const payload = useMemo(() => {
    const plan = useFocus ? focusedProject(project, ask.focus!) : project;
    const files = change ? projectFiles(plan, today()) : {};
    return Object.fromEntries(Object.entries(files).filter(([path]) => !excluded.includes(path) && (!useFocus || !path.endsWith(".canvas"))));
  }, [project, ask.focus, useFocus, change, excluded]);
  const notes = change ? folderNotes.notes.filter((p) => extras.includes(p)) : [];
  const unread = change ? folderNotes.unread.filter((p) => extras.includes(p)) : [];
  const files = { ...payload, ...Object.fromEntries([...notes, ...unread].map((p) => [p, folderNotes.files[p]])), ...guideFiles(), ...(change ? { "ai-request.json": "Generated request identifier; return it unchanged" } : {}) };
  const prompt = buildPrompt(ask, useFocus ? focusedProject(project, ask.focus!) : project, { notes, unread, partial: !!(useFocus || excluded.length) });
  const zip = change ? chatZipName(project) : GUIDE_ZIP;
  const get = () => {
    try {
      validateBundle(files);
      const baseline = change ? captureBaseline(project, payload) : null;
      const bytes = zipFolder(change ? chatFolder(project) : "new-plan", { ...files, ...(baseline ? { "ai-request.json": JSON.stringify({ request: baseline.requestId }) } : {}) });
      if (change) useStore.setState({ aiBaseline: baseline });
      else useStore.setState({ aiBaseline: null });
      download(zip, bytes);
      showToast(`Downloaded ${zip}. Attach it to your AI with the prompt. The export baseline is saved for conflict review.`);
    } catch (e) { showToast((e as Error).message); }
  };
  const allPlanFiles = change ? projectFiles(useFocus ? focusedProject(project, ask.focus!) : project, today()) : {};
  return (
    <section className="fe-section" id="ai-step-2">
      <h3><span className="fe-n">2</span> Send these to your AI chat</h3>
      <p className="fe-help">Download the files, then copy the prompt. Attach the ZIP and paste the prompt in your AI chat.</p>
      {change && ask.focus && <label className="ai-check"><input type="checkbox" checked={focused} onChange={(e) => setFocused(e.target.checked)} />Export the focused target and its connected dependencies</label>}
      <details className="ai-see">
        <summary>Review shared files · {Object.keys(files).length} files · {(Object.values(files).reduce((n, text) => n + textBytes(text), 0) / 1000).toFixed(1)} KB</summary>
        <p className="fe-help">Review the exact files before sharing. Connected dependencies can enlarge a focused handoff. Excluded files stay local. The guide is included.</p>
        {Object.keys(allPlanFiles).filter((p) => !useFocus || !p.endsWith(".canvas")).sort().map((path) => <label className="ai-check" key={path}><input type="checkbox" checked={!excluded.includes(path)} onChange={(e) => setExcluded((old) => e.target.checked ? old.filter((p) => p !== path) : [...old, path])} />{path}</label>)}
        {[...folderNotes.notes, ...folderNotes.unread].map((path) => <label className="ai-check" key={path}><input type="checkbox" checked={extras.includes(path)} onChange={(e) => setExtras((old) => e.target.checked ? [...old, path] : old.filter((p) => p !== path))} />Include {folderNotes.unread.includes(path) ? "unread file" : "note"}: {path}</label>)}
        {Object.keys(guideFiles()).map((path) => <div className="mono" key={path}>{path}</div>)}
        {change && <div className="mono">ai-request.json (request identifier)</div>}
      </details>
      <div className="ai-tiles">
        <button type="button" className="ai-tile" onClick={get}><span className="ai-tile-ic"><Icon name="download" size={18} /></span><span className="ai-tile-text"><b>{change ? "1. Download files" : "1. Download guide"}</b><small className="mono">{zip}</small></span></button>
        <button type="button" className={`ai-tile${copied ? " done" : ""}`} onClick={() => void copy(prompt)}><span className="ai-tile-ic"><Icon name={copied ? "check" : "copy"} size={18} /></span><span className="ai-tile-text"><b>{copied ? "Copied" : "2. Copy prompt"}</b><small>Your request and return instructions</small></span></button>
      </div>
      <p className="ai-note">Attach <b>{zip}</b> and paste the prompt in your AI. Keep editing if needed; changes since this download are checked when the answer returns.</p>
      <details className="ai-see"><summary>See the prompt</summary><textarea className="story mono" rows={10} value={prompt} readOnly aria-label="Chat prompt for manual copying" onFocus={(e) => e.currentTarget.select()} /></details>
    </section>
  );
}

/** Step 3: a zip or files from the AI, or its answer pasted from the chat; then what will change, to apply or not. */
function BringBackStep() {
  const imp = useStore((s) => s.aiImport);
  const applied = useStore((s) => s.aiApplied);
  return (
    <section className="fe-section" id="ai-step-3">
      <h3>
        <span className="fe-n">3</span> Review the AI's answer
      </h3>
      {applied && <Applied text={applied} />}
      {imp ? (
        <Review key={`${imp.at ?? 0}:${imp.fileName}:${Object.keys(imp.files).length}`} imp={imp} />
      ) : (
        <>
          <div className="ai-back">
            <DropZone />
            <PasteAnswer />
          </div>
          <p className="ai-note">You see what will change before anything does, and one Undo takes it all back.</p>
        </>
      )}
    </section>
  );
}

function DropZone() {
  const setAiImport = useStore((s) => s.setAiImport);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const take = async (picked: File[]) => {
    if (!picked.length) return;
    setError(null);
    try {
      const files = validateBundle(await readPicked(picked));
      if (!Object.keys(files).length) {
        setError("There are no .md, .canvas or planner.json files in that. Pick the zip the AI gave you.");
        return;
      }
      setAiImport({ fileName: picked.length === 1 ? picked[0].name : `${picked.length} files`, files });
    } catch (e) {
      setError((e as Error).message || "That file could not be opened.");
    }
  };
  return (
    <label
      className={`drop${over ? " over" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void take(Array.from(e.dataTransfer.files));
      }}
    >
      <input
        type="file"
        accept=".zip,.md,.canvas,.json"
        multiple
        aria-label="Choose the zip from the AI"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = "";
          void take(picked);
        }}
      />
      <Icon name="upload" size={22} />
      <b>Drop its zip here</b>
      <span>or click to choose it. Its .md files work too.</span>
      {error && <span className="drop-error" role="alert">{error}</span>}
    </label>
  );
}

/** For an AI that wrote the files in the chat: its answer pasted, and the files read from it. */
function PasteAnswer() {
  const setAiImport = useStore((s) => s.setAiImport);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (open) area.current?.focus();
  }, [open]);
  const read = () => {
    let result;
    try { result = answerFiles(text); if (result.problems.length) throw new Error(result.problems.join("\n")); validateBundle(result.files); }
    catch (e) { setError((e as Error).message); return; }
    const { files, deletes } = result;
    if (!Object.keys(files).length && !deletes.length) {
      setError("No files were found in it. Ask the AI to write each file under a line File: <its path>, between two lines of ~~~~.");
      return;
    }
    setAiImport({ fileName: "the answer you pasted", files, pasted: true, deletes });
  };
  if (!open) {
    return (
      <button type="button" className="ai-paste-btn" onClick={() => setOpen(true)}>
        <Icon name="paste" size={22} />
        <b>Paste its answer</b>
        <span>when it wrote the files in the chat</span>
      </button>
    );
  }
  return (
    <div className="ai-paste">
      <textarea
        ref={area}
        className="story mono"
        rows={8}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError(null);
        }}
        placeholder={"Paste the AI's whole answer here (Ctrl+V). The app finds the files in it:\nFile: features/feat-005-rate-the-help.md\n~~~~\n---\nid: FEAT-005\n…\n~~~~"}
        aria-label="The AI's answer"
      />
      {error && <p className="drop-error" role="alert">{error}</p>}
      <div className="fe-actions">
        <button type="button" className="btn primary" disabled={!text.trim()} onClick={read}>
          <Icon name="check" size={13} /> Read the answer
        </button>
        <button type="button" className="btn ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** What works with which AI, and the Claude skill for those who use it. */
function ChatTips() {
  const showToast = useStore((s) => s.showToast);
  const skill = () => {
    download(`${SKILL_NAME}-skill.zip`, zipFolder(SKILL_NAME, skillFiles()));
    showToast("Guide downloaded. Use it with an AI that supports custom skills, or read its instructions directly.");
  };
  return (
    <details className="ai-tips">
      <summary>
        <Icon name="info" size={14} /> Help with sharing and long answers
      </summary>
      <ul>
        <li>
          <b>An AI that can run code</b> (such as ChatGPT or Claude with file tools on) checks its own files with the guide's checker and gives you a zip back.
        </li>
        <li>
          <b>An AI that only writes text</b> writes the files in the chat instead. Use <b>Paste its answer</b> in step 3.
        </li>
        <li>
          <b>A long answer</b> may come in several messages: the prompt asks the AI to write the most important files first and go on when you say
          next. Add all batches to the review before applying changes that depend on one another.
        </li>
        <li>
          <b>A big project</b> is a big zip. If your AI says it is too large, focus on one part under <b>More options</b>, select the focused export, and review the sharing list to exclude unnecessary files.
        </li>
        <li>
          <b>Your notes</b>: choose which Markdown notes to include in the sharing list. Only the selected notes go into the ZIP and are named in the prompt.
        </li>
        <li>
          <b>Claude</b> can also keep the guide as a skill, so it knows the files in every chat.{" "}
          <button type="button" className="link-btn" onClick={skill}>
            <Icon name="download" size={12} /> Download the Claude skill
          </button>
        </li>
      </ul>
    </details>
  );
}


/** The parts, features and scenarios whose files an AI's answer says to delete. */
function deletesFor(p: Project, paths: string[]): Entry[] {
  const files: [string, Entry][] = [
    ...p.elements.map((e) => [filePath(p, e), { id: e.id, name: e.name, type: e.type }] as [string, Entry]),
    ...p.features.map((f) => [featurePath(f), { id: f.id, name: f.name, type: "feature" }] as [string, Entry]),
    ...scenariosOf(p).map((sc) => [scenarioPath(sc), { id: sc.id, name: sc.name, type: "scenario" }] as [string, Entry]),
  ];
  return paths.flatMap((path) => files.find(([at]) => path === at || path.endsWith(`/${at}`))?.[1] ?? []);
}

/** Every answer starts as a merge; replacement always requires an explicit choice. */
export function suggestedMode(current: Project, files: PlanFiles): { mode: ImportMode; other?: string } {
  let name = "";
  try {
    name = String((JSON.parse(normalizeFiles(files)["planner.json"] ?? "{}") as { name?: unknown }).name ?? "").trim();
  } catch {
    name = "";
  }
  if (name && name !== current.name) return { mode: "merge", other: name };
  return { mode: "merge" };
}

function Entries({ title, items, open = false }: { title: string; items: Entry[]; open?: boolean }) {
  if (!items.length) return null;
  const shown = items.slice(0, 150);
  return (
    <details className="ai-list" open={open}>
      <summary>
        {title} <span className="cnt">{items.length}</span>
      </summary>
      <ul>
        {shown.map((e) => (
          <li key={e.id}>
            <Icon name={e.type} size={13} />
            <span className="ai-name">{e.name}</span>
            <span className="fid">{e.id}</span>
            {e.what && <span className="ai-what">{e.what}</span>}
          </li>
        ))}
        {items.length > shown.length && <li className="ai-more">and {items.length - shown.length} more</li>}
      </ul>
    </details>
  );
}

export function Review({ imp }: { imp: AiImport }) {
  const current = useStore((s) => s.project);
  const viewOnly = useStore((s) => s.viewOnly);
  const baseline = useStore((s) => s.aiBaseline);
  const { setAiImport, applyImport } = useStore.getState();
  const [suggestion] = useState(() => suggestedMode(current, imp.files));
  const [mode, setMode] = useState<ImportMode>(suggestion.mode);
  const [deleteMissing, setDeleteMissing] = useState(false);
  const [take, setTake] = useState<string[]>([]);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const [nextBatch, setNextBatch] = useState("");
  const [batchError, setBatchError] = useState("");
  const prepared = useMemo(() => {
    try { return { ...prepareAnswer(current, imp.files, baseline, take, excluded), error: "" }; }
    catch (e) { return { files: {}, conflicts: [], preserved: [], error: (e as Error).message }; }
  }, [current, imp.files, baseline, take, excluded]);
  // What a pasted answer says to delete, found by its file's path (with or without the project's folder in front).
  const asked = useMemo(() => deletesFor(current, imp.deletes ?? []), [current, imp.deletes]);
  const [deleteAsked, setDeleteAsked] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);
  const { read, project, review } = useMemo(() => {
    const plan = readPlanFiles(prepared.files, mode === "merge" ? current : null);
    // Validate excluded/conflicting files too: errors must never masquerade as absence.
    const all = readPlanFiles(imp.files, current);
    for (const p of all.problems.filter((p) => p.level === "error")) if (!plan.problems.some((other) => other.file === p.file && other.text === p.text)) plan.problems.push(p);
    if (prepared.error) plan.problems.push({ level: "error", file: "answer", text: prepared.error });
    if (mode === "replace" && (baseline?.partial || prepared.preserved.length || excluded.length || prepared.conflicts.some((c) => !take.includes(c.key)))) plan.problems.push({ level: "error", file: "answer", text: "This is a partial answer or has files kept locally. Use merge to preserve the rest of the project." });
    const remove = deleteAsked ? asked.map((e) => e.id) : [];
    return { read: plan, ...planImport(current, plan, { mode, deleteMissing: !imp.pasted && deleteMissing, remove }) };
  }, [imp, current, mode, deleteMissing, deleteAsked, asked, prepared, baseline, excluded, take]);

  const errors = review.problems.filter((p) => p.level === "error");
  const notes = review.problems.filter((p) => p.level === "warning");
  // Replacing with a different project: say what the new one holds; matching IDs between the two mean nothing.
  const fresh = mode === "replace" && !!suggestion.other;
  const t = review.totals;
  const stats: [number, string][] = fresh
    ? [
        [t.symbols, plural("symbol", t.symbols)],
        [t.parts, `${plural("part", t.parts)} inside them`],
        [t.features, plural("feature", t.features)],
        [t.scenarios, plural("business scenario", t.scenarios)],
        [t.lines, plural("line", t.lines)],
        [review.placed, `${review.placed} placed on the diagrams`],
      ]
    : [
        [review.newSymbols.length, plural("new symbol", review.newSymbols.length)],
        [review.changedSymbols.length, plural("changed symbol", review.changedSymbols.length)],
        [review.newFeatures.length, plural("new feature", review.newFeatures.length)],
        [review.changedFeatures.length, plural("changed feature", review.changedFeatures.length)],
        [review.newScenarios.length, plural("new business scenario", review.newScenarios.length)],
        [review.changedScenarios.length, plural("changed business scenario", review.changedScenarios.length)],
        [review.linesAdded, `${plural("line", review.linesAdded)} added`],
        [review.linesRemoved, `${plural("line", review.linesRemoved)} removed`],
        [review.security, `${plural("security item", review.security)} new or changed`],
        [review.metadata.length, `${review.metadata.length} project details changed`],
        [Number(review.phases), "phase plan changed"],
        [Number(review.views), "diagrams changed"],
        [Number(review.threatModel), "threat diagram changed"],
        [review.removed.length, `${review.removed.length} to delete`],
        [review.placed, `${review.placed} placed on the diagrams`],
      ];
  const shown = stats.filter(([n]) => n > 0);
  const nothing = !review.changed;
  const blocked = review.blocked || (mode === "replace" && !replaceConfirmed);
  const all = (list: { id: string; name: string; type: Entry["type"] }[]) => list.map(({ id, name, type }) => ({ id, name, type }));
  const hasEntries = fresh || [review.newSymbols, review.changedSymbols, review.newFeatures, review.changedFeatures, review.newScenarios, review.changedScenarios, review.removed].some((list) => list.length);
  const answerFileCount = Object.keys(imp.files).filter((path) => !/(^|\/)ai-request\.json$/.test(path) && !path.includes(".guide/")).length;

  const apply = () => {
    if (nothing || blocked || viewOnly) return;
    if (imp.fromFolder) finishExternalReview();
    const parts = shown.map(([, label]) => label).join(", ") || "reviewed project details";
    applyImport(project, fresh ? `Replaced ${current.name} with ${read.name}: ${parts}.` : `Applied the AI's files: ${parts}.`);
  };

  return (
    <div className="ai-review" ref={box}>
      <header className="ai-review-head">
        <Icon name="file" size={15} />
        <b>{imp.fileName}</b>
        <span className="ai-file">{[read.name, plural("answer file", answerFileCount)].filter(Boolean).join(" · ")}</span>
        <button type="button" className="icon-btn" aria-label="Close without applying" title="Close without applying" onClick={() => setAiImport(null)}>
          <Icon name="x" size={13} />
        </button>
      </header>

      {!read.read && !asked.length && !errors.length && !prepared.conflicts.length && !review.changed ? (
        <p className="ai-notice">These files contain no changes to your plan.</p>
      ) : (
        <>
          {fresh && (
            <p className="ai-notice">
              You selected replacement with <b>{suggestion.other}</b>. It replaces <b>{current.name}</b> ({plural("symbol", current.elements.length)},{" "}
              {plural("feature", current.features.length)}). Download this project first (in step 2) if you want to keep a copy.
            </p>
          )}
          {/* A pasted answer holds only what the AI changed, so it is merged; a zip can also replace the project. */}
          {suggestion.other && <p className="ai-notice">The answer names a different project. Merge is the default; you can create it separately below.</p>}
          <p className="fe-help">
            {mode === "merge"
              ? `The parts, features and scenarios ${imp.pasted ? "in the answer" : "in the files"} are added or updated. Everything else stays as it is.`
              : `The project becomes exactly what the files hold${read.name ? `, named ${read.name}` : ""}. Undo brings the current one back.`}
          </p>

          <p className="ai-review-summary" role="status">{errors.length ? "Fix the file problems below before applying." : review.changed ? `${plural("change", review.details.length)} ready to review.` : "Your plan has no selected changes."}{prepared.conflicts.length > 0 && ` ${plural("file", prepared.conflicts.length)} need a choice; your current versions are kept by default.`}</p>

          {review.problems.length > 0 && (
            <details className={`ai-problems${errors.length ? " has-errors" : ""}`} open={errors.length > 0}>
              <summary>
                <Icon name="warn" size={14} />
                {[errors.length ? `${plural("problem", errors.length)}: fix these before applying` : "", notes.length ? plural("note", notes.length) : ""].filter(Boolean).join(" · ")}
              </summary>
              <ul>
                {[...errors, ...notes].map((p, i) => (
                  <li key={i} className={p.level}>
                    <span className="ai-path">{p.file}</span> {p.text}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {hasEntries && <details className="ai-see"><summary>Changed parts, features and scenarios</summary>{fresh ? (
            <>
              <Entries title="Symbols" items={all(read.elements.filter((e) => !e.parent))} />
              <Entries title="Features" items={all(read.features.map((f) => ({ ...f, type: "feature" as const })))} />
            </>
          ) : (
            <>
              <Entries title="New symbols" items={review.newSymbols} />
              <Entries title="Changed symbols" items={review.changedSymbols} />
              <Entries title="New features" items={review.newFeatures} />
              <Entries title="Changed features" items={review.changedFeatures} />
              <Entries title="New business scenarios" items={review.newScenarios} />
              <Entries title="Changed business scenarios" items={review.changedScenarios} />
              {mode === "replace" && <Entries title="Deleted, because they are not in the files" items={review.removed} />}
            </>
          )}</details>}

          {imp.pasted && asked.length > 0 && (
            <div className="ai-missing">
              <Entries title="It says to delete" items={asked} open />
              <label className="ai-check">
                <input type="checkbox" checked={deleteAsked} onChange={(e) => setDeleteAsked(e.target.checked)} />
                Delete {asked.length === 1 ? "it" : `these ${asked.length}`} from the project too
              </label>
            </div>
          )}

          {mode === "merge" && !imp.pasted && review.missing.length > 0 && (
            <details className="ai-missing"><summary>Files absent from this answer · kept in your plan</summary>
              <Entries title="Not in the AI's files" items={review.missing} />
              <p className="fe-help">A partial answer usually leaves files out. Only use this if you reviewed every listed removal and requested those deletions.</p>
              <label className="ai-check">
                <input type="checkbox" checked={deleteMissing} onChange={(e) => setDeleteMissing(e.target.checked)} />
                Delete these {review.missing.length} from the project
              </label>
            </details>
          )}

          {prepared.preserved.length > 0 && <p className="ai-notice">Kept newer local versions of {prepared.preserved.length} files that the answer returned unchanged.</p>}
          {prepared.conflicts.map((c) => <details className="ai-problems" key={c.key}><summary>{c.path} · {take.includes(c.key) ? "use AI answer" : "keep current version"}</summary><p>{c.reason}. Your local version stays unless you select the answer.</p><label className="ai-check"><input type="checkbox" checked={take.includes(c.key)} onChange={(e) => setTake((old) => e.target.checked ? [...old, c.key] : old.filter((k) => k !== c.key))} />Use the answer for {c.path}</label><div className="ai-diff"><div><b>Current</b><pre>{c.current}</pre></div><div><b>Answer</b><pre>{c.answer}</pre></div></div></details>)}
          {review.details.length > 0 && <details className="ai-see"><summary>Before and after: {plural("change", review.details.length)}</summary><ul className="ai-stats" aria-label="Summary">{shown.map(([, label]) => <li key={label}>{label}</li>)}</ul>{review.details.map((d) => <details key={d.path}><summary>{d.path}</summary><div className="ai-diff"><div><b>Current</b><pre>{d.before}</pre></div><div><b>After applying</b><pre>{d.after}</pre></div></div></details>)}</details>}
          <details className="ai-see"><summary>More import options</summary>
            <div className="seg" role="radiogroup" aria-label="How to bring the files in">
              <button type="button" role="radio" aria-checked={mode === "merge"} className={mode === "merge" ? "on" : ""} onClick={() => setMode("merge")}>Merge into this project</button>
              <button type="button" role="radio" aria-checked={mode === "replace"} className={mode === "replace" ? "on" : ""} onClick={() => { setMode("replace"); setReplaceConfirmed(false); }}>Replace this project</button>
            </div>
            {mode === "replace" && <label className="ai-check"><input type="checkbox" checked={replaceConfirmed} onChange={(e) => setReplaceConfirmed(e.target.checked)} />Replace the current project, including the listed removals</label>}
            <details className="ai-see"><summary>Choose files to include</summary>{Object.keys(imp.files).map((path) => <label className="ai-check" key={path}><input type="checkbox" checked={!excluded.includes(path)} onChange={(e) => setExcluded((old) => e.target.checked ? old.filter((p) => p !== path) : [...old, path])} />{path}</label>)}</details>
          </details>
          {nothing && !errors.length && <p className="ai-notice">No selected changes to apply. Conflicting files stay local until you select their answer versions.</p>}
          <details className="ai-see"><summary>Add another answer batch</summary><textarea className="story mono" rows={5} value={nextBatch} onChange={(e) => setNextBatch(e.target.value)} aria-label="Next answer batch" /><button type="button" className="btn ghost" onClick={() => {
            try {
              const batch = answerFiles(nextBatch);
              if (batch.problems.length) throw new Error(batch.problems.join("\n"));
              if (!Object.keys(batch.files).length && !batch.deletes.length) throw new Error("No complete files or deletions found.");
              const files = combineAnswerFiles(imp.files, batch.files);
              setAiImport({ ...imp, files, deletes: [...(imp.deletes ?? []), ...batch.deletes], at: Date.now() });
            } catch (e) { setBatchError((e as Error).message); }
          }}>Add batch for review</button>{batchError && <p role="alert">{batchError}</p>}</details>
        </>
      )}

      <div className="ai-apply">
        {imp.fromFolder && nothing && !errors.length && <button type="button" className="btn primary" disabled={viewOnly} onClick={() => { finishExternalReview(); setAiImport(null); void saveManually(); }}>Keep the current plan and save</button>}
        {viewOnly && <p className="ai-notice">View only is on. Switch to Edit in the top bar to apply these changes.</p>}
        <button type="button" className="btn primary" disabled={nothing || viewOnly || blocked} onClick={apply}>
          <Icon name="check" size={14} /> {mode === "replace" ? "Replace the project" : "Apply the changes"}
        </button>
        {suggestion.other && !imp.fromFolder && <button type="button" className="btn ghost" disabled={viewOnly || errors.length > 0} onClick={() => {
          const read = readPlanFiles(imp.files, null);
          const empty: Project = { name: read.name ?? "New AI plan", elements: [], features: [], relations: [], views: [] };
          const result = planImport(empty, read, { mode: "replace", deleteMissing: false });
          if (!result.review.blocked) void createFromAnswer(result.project).catch((e: Error) => useStore.getState().showToast(e.message));
        }}>Create as another project</button>}
        <button type="button" className="btn ghost" onClick={() => setAiImport(null)}>Cancel</button>
      </div>
    </div>
  );
}

function Applied({ text }: { text: string }) {
  const show = () => {
    const s = useStore.getState();
    const system = s.project.views.find((v) => !v.owner);
    useStore.setState({ activity: "explorer", sidebarOpen: true, viewId: system?.id ?? s.viewId });
  };
  const undo = () => {
    useStore.getState().undo();
    useStore.setState({ aiApplied: null });
  };
  return (
    <div className="ai-done" role="status">
      <Icon name="check" size={18} />
      <p>{text}</p>
      <div className="fe-actions">
        <button type="button" className="btn primary small" onClick={show}>
          <Icon name="canvas" size={12} /> Show on the diagram
        </button>
        <button type="button" className="btn ghost small" onClick={undo}>
          <Icon name="undo" size={12} /> Undo
        </button>
      </div>
    </div>
  );
}

function ExternalChanges() {
  const state = useExternalReview((s) => s);
  if (!state.pending) return null;
  return <section className="ai-problems" role="status"><b>External files need review</b><p>Your working plan and undo history are preserved. Folder saving is paused.</p>{state.problems.map((p, i) => <p key={i}>{p.file}: {p.text}</p>)}{!state.problems.length && <button type="button" className="btn primary" onClick={reviewExternalChanges}>Review external changes</button>}</section>;
}

function PreviousWindowProject() {
  const previous = useStore((s) => s.previousWindowProject);
  const editing = useEditing();
  if (!previous) return null;
  return <p className="ai-note">Previous window project: {previous.name}. <button type="button" className="link-btn" disabled={!editing} onClick={() => void restoreWindowProject().catch((e: Error) => useStore.getState().showToast(e.message))}>Restore it</button></p>;
}
