import type { IconName } from "../Icon";
import type { Project, View } from "../../model/types";
import type { Lens } from "../../store/useStore";

export type LensInfo = {
  id: Lens;
  label: string;
  icon: IconName;
  hint: string;
  /** Whether the tab shows on this view. The Data (ER diagram) and Security views will only show where they have something. */
  available: (p: Project, v: View) => boolean;
};

/** The tabs above the diagram, in order. */
export const LENSES: LensInfo[] = [
  { id: "architecture", label: "Architecture", icon: "canvas", hint: "The diagram: what exists and how it connects. You draw this one.", available: () => true },
  { id: "sequence", label: "Sequence", icon: "sequence", hint: "A feature step by step: who calls whom, in order. Built from the feature's steps.", available: () => true },
  { id: "api", label: "API", icon: "endpoint", hint: "Every endpoint's contract: method, path, auth, request, response and errors. Built from the endpoints' fields.", available: () => true },
];
