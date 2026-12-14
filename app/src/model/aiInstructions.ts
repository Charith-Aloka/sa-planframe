/** Shared rules for every generated AI entry point. The downloadable guide mirrors these. */
export const AI_REVIEW_RULES = [
  "Keep generated threats open. Documented controls do not prove implementation. Close a threat only after explicit review and validation, recording evidence and the reviewer in security notes. Use a separate acceptance reason for accepted risks.",
  "Report the checker's error and warning counts, including unresolved security findings. OK with warnings does not establish security or completed implementation. If the checker cannot run, say it was not run and list manual checks; never claim it passed.",
  "Never include secret values, passwords or tokens. Record only their names and storage locations.",
  "Do not accept a security risk on the user's behalf. Propose an acceptance reason for review; set accepted only when the user has explicitly accepted that risk.",
  "Planning changes design files only. Preserve existing build status, code links, security record IDs and review evidence. New design parts are planned; do not claim they are implemented or tested.",
];

export const AI_ANSWER_RULES = [
  "Return only supplied context and files added or changed for this request. An omitted file stays local; omission is not a deletion instruction. Propose deletions explicitly by path and ID, with a reason, for the user's review.",
  "If ai-request.json is supplied, return it unchanged, including a File: ai-request.json block in pasted answers. Never invent or change its request identifier. Include it in every answer batch.",
  "For pasted answers, use File: <relative path> followed by the complete file between two lines of ~~~~. Use Delete: <relative path> only for an explicit proposed deletion. Never use ellipses or truncate a file. End each message at a complete file boundary; list remaining files and wait for next. The user can combine batches before applying them.",
  "Use one project root and unique relative paths. Keep each file below 4 MB and the whole answer below 32 MB / 1500 files. Split a larger task into smaller requests; a single combined import must still fit these limits.",
];
