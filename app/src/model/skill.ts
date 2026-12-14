// The Claude skill the AI section hands out: written instructions plus reference data from the catalog.

import SKILL_MD from "../skill/SKILL.md?raw";
import FORMAT_MD from "../skill/reference/format.md?raw";
import CHECK_PY from "../skill/scripts/check_plan.py?raw";
import { GUIDE_DIR } from "./agent";
import type { PlanFiles } from "./files";
import { planSpec, typesMarkdown } from "./skillData";

/** Folder name inside the zip; Claude reads the skill's name from SKILL.md. */
export const SKILL_NAME = "nex6one-planner";

export function skillFiles(): PlanFiles {
  return {
    "SKILL.md": SKILL_MD,
    "reference/format.md": FORMAT_MD,
    "reference/types.md": typesMarkdown(),
    "scripts/check_plan.py": CHECK_PY,
    "scripts/plan_spec.json": `${JSON.stringify(planSpec(), null, 2)}\n`,
  };
}

/** The skill's files in .guide/ of a project's folder inside its code, where a coding agent reads them. */
export function guideFiles(): PlanFiles {
  return Object.fromEntries(Object.entries(skillFiles()).map(([path, text]) => [`${GUIDE_DIR}/${path}`, text]));
}
