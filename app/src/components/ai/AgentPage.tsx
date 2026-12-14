import { useEffect, useMemo, useState } from "react";
import { phaseLabel, phasesOf } from "../../model/phases";
import { AGENT_JOBS, agentPrompt, GUIDE_DIR, plannerFolderName, rootNote } from "../../model/agent";
import { buildCount, isBuildable, nextUp, unplannedCount } from "../../model/build";
import { TYPES } from "../../model/catalog";
import { scenarioProgress, scenariosOf } from "../../model/scenarios";
import { canUseFolders } from "../../storage/folder";
import { addNoteToCode, knowsCodeFolder, moveIntoCode, useExternalReview, useFolderLog, useSave, WATCH_MS } from "../../storage/projects";
import { useEditing, useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { PromptBox, StepActions, useCopied, WantStep } from "./AiMain";

// The AI section with a coding agent: the plan's folder sits in the code's folder, with AGENTS.md telling any agent how
// to map the code into the plan, build from it and mark what it built. The app watches the folder and draws what the
// agent writes.

const run = (work: () => Promise<void>) => () => void work().catch((e: Error) => useStore.getState().showToast(e.message));

export function AgentPage() {
  const source = useStore((s) => s.source);
  const project = useStore((s) => s.project);
  const job = useStore((s) => s.agentAsk.job);
  const step = useStore((s) => s.aiStep);
  const location = useStore((s) => s.agentAsk.folder ?? "");
  // The plan's folder as the agent sees it from the code's top folder.
  const folder = location.trim() || source?.folder || plannerFolderName(project.name);
  return (
    <>
      {step === 1 && <><ConnectStep folder={folder} /><details className="ai-see"><summary>More connection options</summary>
        <label className="ai-opt"><span className="ai-opt-label">Plan path from the code folder</span><input className="crit-text mono" value={location} placeholder={source?.folder ?? plannerFolderName(project.name)} onChange={(e) => useStore.getState().setAgentAsk({ folder: e.target.value })} aria-label="Plan path from code folder" /></label>
        <p className="fe-help">Prompts run from the code's top folder. For a plan stored elsewhere, enter its relative or absolute path. This configures prompts; it does not verify folder access.</p>
      </details></>}
      {step === 2 && <><JobStep folder={folder} />{job === "plan" && <WantStep n={2} folder={folder} embedded />}</>}
      {step === 3 && <WatchStep n={3} />}
      <StepActions step={step} mode="agent" />
    </>
  );
}

/** Step 1: the plan in a folder inside the code, and the note that points the code's agents at it. */
function ConnectStep({ folder }: { folder: string }) {
  const source = useStore((s) => s.source);
  const code = useStore((s) => s.project.info?.code?.trim() ?? "");
  const editing = useEditing();
  const linked = !!source && !!code;
  return (
    <section className="fe-section" id="ai-step-1">
      <h3>
        <span className="fe-n">1</span> Connect the plan to your code
        {linked && <span className="fe-count">configured</span>}
      </h3>
      {linked ? (
        <>
          <p className="ag-state">
            <Icon name="code" size={14} /> Plan folder: <code>{source.folder}</code>. Configured code location: {code === ".." ? "the parent folder" : <code>{code}</code>}. The prompt points your agent to{" "}
            <code>{source.folder}/AGENTS.md</code> there.
          </p>
          <details className="ai-see">
            <summary>What is in the plan's folder for your agent</summary>
            <ul className="ag-files">
              <li>
                <code>AGENTS.md</code> how to draw the code into the plan, build from it and mark what it built
              </li>
              <li>
                <code>CLAUDE.md</code> points Claude Code at AGENTS.md
              </li>
              <li>
                <code>{GUIDE_DIR}/</code> the file format, every kind of part, how to plan well, and the checker
              </li>
            </ul>
            <p className="ai-note">The app keeps these current on every save. Commit the plan's folder with your code.</p>
          </details>
          <details className="ai-see"><summary>Keep the plan updated on future coding tasks</summary><NoteBlock folder={folder} /></details>
        </>
      ) : (
        <>
          <p className="fe-help">
            {source ? `The plan is in ${source.folder}, which is not linked to any code yet.` : "This plan is kept in this window only."} Put it in a folder inside your
            code, where your agent can read and write it: it becomes <code>{plannerFolderName(useStore.getState().project.name)}</code>, with instructions for the agent.
          </p>
          <div className="fe-actions">
            <button type="button" className="btn primary" disabled={!canUseFolders() || !editing} onClick={run(moveIntoCode)}>
              <Icon name="folder" size={14} /> Put the plan in its code folder…
            </button>
            {source && (
              <label className="ag-code">
                or say where the code is:
                <input
                  className="crit-text mono"
                  placeholder="e.g. .. or C:\code\shop"
                  defaultValue=""
                  disabled={!editing}
                  aria-label="Where the code is"
                  onKeyDown={(e) => {
                    const v = (e.target as HTMLInputElement).value.trim();
                    if (e.key === "Enter" && v) useStore.getState().updateProjectInfo({ code: v });
                  }}
                />
              </label>
            )}
          </div>
          <p className="ai-note">Pick the code's top folder: the one with your package.json, .git or solution file.</p>
        </>
      )}
    </section>
  );
}

/** A note for the code's own AGENTS.md and CLAUDE.md, so every task keeps the plan in step, even when not asked. */
function NoteBlock({ folder }: { folder: string }) {
  const source = useStore((s) => s.source);
  const [canWrite, setCanWrite] = useState(false);
  const [copied, copy] = useCopied();
  const note = rootNote(folder);
  useEffect(() => {
    let live = true;
    void knowsCodeFolder().then((ok) => live && setCanWrite(ok));
    return () => {
      live = false;
    };
  }, [source?.id]);
  const add = async () => {
    const res = await addNoteToCode();
    const toast = useStore.getState().showToast;
    if ("error" in res) toast(res.error);
    else toast(res.done.length ? `Added the note to ${res.done.join(" and ")} in the code's top folder.` : "The code's AGENTS.md and CLAUDE.md have the note already.");
  };
  return (
    <div className="ag-note">
      <p className="fe-help">
        <b>Once:</b> add a short note to <code>AGENTS.md</code> and <code>CLAUDE.md</code> in the code's top folder. Agents read them on every task, so they keep the
        plan in step whatever you ask.
      </p>
      <div className="fe-actions">
        {canWrite && (
          <button type="button" className="btn soft" onClick={() => void add()}>
            <Icon name="edit" size={14} /> Add the note for me
          </button>
        )}
        <button type="button" className="btn ghost" onClick={() => void copy(note)}>
          <Icon name={copied ? "check" : "copy"} size={14} /> {copied ? "Copied" : "Copy the note"}
        </button>
      </div>
      <details className="ai-see">
        <summary>See the note</summary>
        <pre className="ai-prompt-text">{note}</pre>
      </details>
    </div>
  );
}

/** Step 2: the job, what it is about, and the prompt (for Plan, the next step asks what to plan). */
function JobStep({ folder }: { folder: string }) {
  const project = useStore((s) => s.project);
  const ask = useStore((s) => s.agentAsk);
  const { setAgentAsk } = useStore.getState();
  const empty = !project.elements.length;
  const job = ask.job;
  const targets = useMemo(() => {
    const parts = project.elements.filter((e) => !e.parent && isBuildable(e.type));
    // Phases with features still to do.
    const phases = phasesOf(project).filter((ph) => project.features.some((f) => f.phase === ph.id && f.status !== "Done"));
    return { features: nextUp(project), parts, scenarios: scenariosOf(project).filter((s) => scenarioProgress(project, s).status !== "Done"), phases };
  }, [project]);
  const prompt = job === "plan" ? "" : agentPrompt(project, job, folder, ask.target, ask.text);
  const about =
    job === "map"
      ? `${empty ? "The agent reads your code and creates the plan" : "The agent adds what the code has and the plan is missing"}. It records code locations, verified work and incomplete parts.`
      : job === "build"
        ? "The agent builds from the plan and marks it as it goes. What it adds that the plan does not have comes back flagged, for you to keep or not in Build."
        : job === "sync"
          ? "For code written without the plan: the agent compares them, marks what is built, adds what the code has with the flag, and fixes what differs, noting why."
          : "";
  return (
    <section className="fe-section" id="ai-step-2">
      <h3>
        <span className="fe-n">2</span> What should it do?
      </h3>
      <div className="ag-jobs" role="radiogroup" aria-label="What the agent does">
        {AGENT_JOBS.map((j) => (
          <button key={j.id} type="button" role="radio" aria-checked={job === j.id} className={`ag-job${job === j.id ? " on" : ""}`} onClick={() => setAgentAsk({ job: j.id, target: null })}>
            <b>{j.label}</b>
            <span>{j.says}</span>
          </button>
        ))}
      </div>
      {job !== "plan" && (
        <>
          <p className="fe-help">{about}</p>
          {job === "build" && (
            <label className="ai-opt">
              <span className="ai-opt-label">Build</span>
              <select value={ask.target ?? ""} onChange={(e) => setAgentAsk({ target: e.target.value || null })} aria-label="What to build">
                <option value="">What is next in the plan</option>
                {targets.phases.length > 0 && (
                  <optgroup label="Phases not done">
                    {targets.phases.map((ph) => (
                      <option key={ph.id} value={ph.id}>
                        {phaseLabel(project, ph)}
                      </option>
                    ))}
                  </optgroup>
                )}
                {targets.scenarios.length > 0 && (
                  <optgroup label="Business scenarios not done">
                    {targets.scenarios.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.id} {s.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {targets.features.length > 0 && (
                  <optgroup label="Features not done">
                    {targets.features.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.id} {f.name} ({f.status})
                      </option>
                    ))}
                  </optgroup>
                )}
                {targets.parts.length > 0 && (
                  <optgroup label="Parts">
                    {targets.parts.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name} · {TYPES[e.type].label}
                        {e.build === "done" ? " (built)" : ""}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
          )}
          <textarea
            id="ag-more"
            className="story"
            rows={2}
            value={ask.text}
            onChange={(e) => setAgentAsk({ text: e.target.value })}
            aria-label="Anything else to say"
            placeholder={`Anything else to say (optional). ${job === "map" ? "e.g. The backend is in /server and the web app in /web; skip /legacy." : job === "build" ? "e.g. Use the existing auth middleware; write tests with Vitest." : "e.g. Only the payments module changed."}`}
          />
          <PromptBox prompt={prompt} />
          <p className="ai-note">Start your agent in the code's top folder and paste the prompt. The app loads what it saves in {folder} as it works.</p>
        </>
      )}
    </section>
  );
}

/** Last step: the app watching the folder, and what came in lately. */
function WatchStep({ n }: { n: number }) {
  const source = useStore((s) => s.source);
  const project = useStore((s) => s.project);
  const save = useSave((s) => s);
  const pending = useExternalReview((s) => s.pending);
  const log = useFolderLog((s) => s.changes);
  const c = buildCount(project.elements);
  const added = unplannedCount(project);
  return (
    <section className="fe-section" id={`ai-step-${n}`}>
      <h3>
        <span className="fe-n">{n}</span> Watch it fill in
      </h3>
      {source && save.state === "saved" && !pending ? (
        <p className="ag-state">
          <span className="ag-live" aria-hidden="true" /> Watching <code>{source.folder}</code>: what the agent saves shows up within a few seconds (every{" "}
          {WATCH_MS / 1000} seconds while it is writing), on the diagrams and in Build.
        </p>
      ) : (
        <p className="fe-help">{pending ? "External files need review; folder saving is paused and your working plan is preserved." : save.state === "error" ? save.text : save.state === "saving" ? "Saving local changes; external reloads wait until saving finishes." : source ? "Folder access is not confirmed. Reconnect and save before relying on live updates." : "Once the plan is in a folder, the app loads what the agent saves there as it works."}</p>
      )}
      <div className="ag-sum">
        <span>
          <b>{c.done}</b> of {c.total} parts built
        </span>
        <span>
          <b>{c.building}</b> being built
        </span>
        <button type="button" className="link-btn" onClick={() => useStore.setState({ activity: "build", buildPage: "review", sidebarOpen: true })}>
          <b>{added}</b> added while building, to review
        </button>
      </div>
      {log.length > 0 && (
        <ul className="bd-log">
          {log.slice(0, 8).map((ch) => (
            <li key={ch.at}>
              <span className="mono">{new Date(ch.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span> {ch.text}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
