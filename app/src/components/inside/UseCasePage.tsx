import { useMemo } from "react";
import { tableLinks, tablesForUseCase, tablesOf, type Access } from "../../model/data";
import { elementById } from "../../model/paths";
import { derivedFlow, useCaseSequence } from "../../model/sequence";
import { useStore } from "../../store/useStore";
import { ScrollArea } from "../HandScroll";
import { Icon } from "../Icon";
import { ToolSwitch } from "../ToolSwitch";
import { LensEmpty } from "../lenses/LensTabs";
import { SequenceDiagram, ZoomBox } from "../lenses/SequenceLens";
import { ErdDiagram } from "./ErdView";

function useUseCase() {
  const project = useStore((s) => s.project);
  const id = useStore((s) => s.useCase);
  const uc = id ? elementById(project, id) : undefined;
  return { project, uc };
}

/** Tabs of the use case level, in the breadcrumb row: its flow as a sequence, and the data it touches. */
export function UseCaseTabs() {
  const tab = useStore((s) => s.ucTab);
  const setUcTab = useStore((s) => s.setUcTab);
  const tabs = [
    { id: "sequence" as const, label: "Sequence", icon: "sequence" as const, hint: "Its flow step by step: API, logic, data, and what happens when a step fails" },
    { id: "data" as const, label: "Data", icon: "entity" as const, hint: "The tables it reads and writes, as an ER diagram" },
  ];
  return (
    <div className="lens-tabs" role="tablist" aria-label="How to show this use case">
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} title={t.hint} onClick={() => setUcTab(t.id)}>
          <Icon name={t.icon} size={13} />
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function UseCaseBar() {
  const { project, uc } = useUseCase();
  const { setFlow, select } = useStore.getState();
  if (!uc) return null;
  const callers = project.relations.filter((r) => r.to === uc.id).flatMap((r) => elementById(project, r.from) ?? []);
  const written = !!uc.flow?.length;
  return (
    <div className="toolbar-wrap">
      <div className="toolbar lens-bar" role="toolbar" aria-label={uc.name}>
        <ToolSwitch />
        <Icon name="usecase" size={16} className="uc-icon" />
        <b className="uc-title">{uc.name}</b>
        <span className="fid">{uc.id}</span>
        {callers.map((c) => (
          <button key={c.id} type="button" className="api-chip" onClick={() => select(c.id, true)} title={`${c.name} calls it`}>
            <Icon name={c.type} size={11} /> {c.name}
          </button>
        ))}
        <span className={`uc-flow${written ? " written" : ""}`}>{written ? `Written flow · ${uc.flow?.length} steps` : "Built from its lines"}</span>
        {!written && (
          <button type="button" className="btn small soft" onClick={() => setFlow(uc.id, derivedFlow(project, uc))} title="Start a written flow from what is drawn, then change it in the file on the right">
            Write the flow
          </button>
        )}
        <span className="tb-hint">Change the steps in the file on the right · a step between two parts with no line adds the line</span>
      </div>
    </div>
  );
}

/** One level below a service: a use case's sequence, or the tables it touches. */
export function UseCaseView() {
  const { project, uc } = useUseCase();
  const tab = useStore((s) => s.ucTab);
  const sel = useStore((s) => s.sel);
  const { select, setUcTab } = useStore.getState();
  const seq = useMemo(() => (uc ? useCaseSequence(project, uc) : null), [project, uc]);
  const data = useMemo(() => {
    if (!uc) return null;
    const all = tablesOf(project);
    const touched = tablesForUseCase(project, uc.id);
    const keys = new Set(touched.map((t) => t.table.key));
    const links = tableLinks(all);
    // Tables linked to the ones it touches, shown faded for context.
    const near = all.filter((t) => !keys.has(t.key) && links.some((l) => (keys.has(l.from) && l.to === t.key) || (keys.has(l.to) && l.from === t.key)));
    return { tables: [...touched.map((t) => t.table), ...near], access: new Map<string, Access>(touched.map((t) => [t.table.key, t.access])), faded: new Set(near.map((t) => t.key)) };
  }, [project, uc]);
  if (!uc || !seq || !data) return null;

  if (tab === "data") {
    if (!data.tables.length) {
      return (
        <LensEmpty icon="entity" title={`No tables found for ${uc.name}`} action={["See its sequence", () => setUcTab("sequence")]}>
          Tables are found through the adapters it uses: a line from the adapter to a table inside a database, or a "maps" field on the adapter that names the tables.
        </LensEmpty>
      );
    }
    return (
      <ScrollArea>
        <div className="erd-page">
          <p className="erd-intro">
            Tables <b>{uc.name}</b> touches{data.faded.size ? ", and faded, the tables they link to" : ""}.
          </p>
          <ErdDiagram tables={data.tables} access={data.access} faded={data.faded} sel={sel} onPick={(t) => select(t.el?.id ?? t.db?.id ?? null, true)} />
        </div>
      </ScrollArea>
    );
  }
  if (!seq.rows.length) {
    return (
      <LensEmpty icon="sequence" title={`${uc.name} has no flow yet`}>
        Connect it: a line from the endpoint that calls it, and lines from it to the adapters it uses. Or write its steps in the file on the right.
      </LensEmpty>
    );
  }
  return (
    <ZoomBox key={uc.id}>
      <SequenceDiagram seq={seq} sel={sel} onPick={(id) => select(id, true)} onOpen={(id) => select(id)} />
    </ZoomBox>
  );
}
