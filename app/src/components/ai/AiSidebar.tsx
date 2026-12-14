import { useStore } from "../../store/useStore";

const STEPS = { chat: ["Request", "Send to AI", "Review answer"], agent: ["Connect folder", "Choose task", "See updates"] };

/** Side panel of the AI section: the steps of the way chosen (an AI chat or a coding agent), as links into the page. */
export function AiSidebar() {
  const loaded = useStore((s) => !!s.aiImport);
  const applied = useStore((s) => !!s.aiApplied);
  const mode = useStore((s) => s.aiMode);
  const step = useStore((s) => s.aiStep);
  const steps = STEPS[mode];
  return (
    <aside className="pane-left side-panel" aria-label="AI">
      <div className="side-head">
        <span>AI</span>
      </div>
      <p className="side-intro">
        {mode === "agent"
          ? "A coding agent in your code reads and writes the plan's files. This app never talks to an AI itself."
          : "Plan with any AI chat: ChatGPT, Claude, Gemini, Copilot. This app never talks to an AI itself."}
      </p>
      <nav className="ai-steps" aria-label="Steps">
        {steps.map((label, i) => (
          <button key={label} type="button" className={`ai-step${step === i + 1 ? " on" : ""}`} aria-current={step === i + 1 ? "step" : undefined} onClick={() => useStore.setState({ aiStep: (i + 1) as 1 | 2 | 3 })}>
            <span className="fe-n">{i + 1}</span>
            <span className="ai-step-label">{label}</span>
            {mode === "chat" && i === 2 && loaded && <span className="tag">to review</span>}
            {mode === "chat" && i === 2 && !loaded && applied && <span className="tag">applied</span>}
          </button>
        ))}
      </nav>
      <p className="side-foot">
        {mode === "agent"
          ? "AGENTS.md and the guide are plain text in the plan's folder. Open them to see exactly what your agent reads."
          : "The project, its guide and the prompt are plain text. Open them to see exactly what the AI gets."}
      </p>
    </aside>
  );
}
