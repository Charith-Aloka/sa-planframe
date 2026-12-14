import { sampleProject } from "./sample";
import type { Project } from "./types";

export type SampleProject = {
  id: string;
  title: string;
  description: string;
  tags: string[];
  project: Project;
};

/** Add complete, reviewed example plans here. Opening one always copies it; the bundled example stays unchanged. */
export const SAMPLE_PROJECTS: readonly SampleProject[] = [
  {
    id: "itsm", title: "IT service desk",
    description: "Follow a support ticket from the requester portal through services, data and notifications. Explore scenarios, flows, security and build tracking.",
    tags: ["Internal tool", "Services", "Security"], project: sampleProject,
  },
];

export function sampleById(id: string): SampleProject {
  const sample = SAMPLE_PROJECTS.find((entry) => entry.id === id);
  if (!sample) throw new Error("This sample is no longer available. Choose another sample project.");
  return sample;
}

export const copySample = (id: string) => structuredClone(sampleById(id).project);
const originals = new Set(SAMPLE_PROJECTS.map((sample) => JSON.stringify(sample.project)));
/** Names alone cannot identify an unchanged example: manual edits must still be protected. */
export const isUnchangedSample = (project: Project) => originals.has(JSON.stringify(project));
