// These are statements in a design document, never proof of implementation.
export type ControlState = "present" | "absent" | "unknown";
export const TRANSPORT = /\btls\b|\bhttps\b|\bmtls\b|\bssl\b|\bwss\b|\bencrypt(?:ed|ion)?\b/i;
export const AUTHENTICATION = /\bjwt\b|\btokens?\b|oauth|oidc|saml|api[ -]?key|\bsigned\b|signature|hmac|\bmtls\b|password|certificate|session|managed identity|\bsas\b|client secret|\bsso\b|\bauthenticated\b|sign[- ]?in/i;
export const AT_REST = /\baes(?:[- ]?256)?\b|\btde\b|\bencrypt(?:ed|ion)?\b|\bkms\b/i;
const NEGATIVE = /\b(no|not|none|without|disabled?|off|false|unsupported|unavailable|missing|unimplemented|unencrypted|plaintext|pending|planned|optional|todo)\b|\b(?:to be|will be|should be|must be|not yet|doesn.t|isn.t|won.t)\b/i;

/** Conservative interpretation: negated, future and contradictory claims cannot establish a control. */
export function controlState(text: string, pattern: RegExp, allowYes = false): ControlState {
  const clauses = text.split(/[;\n,]|\.(?:\s|$)|\b(?:but|however)\b/i).map((s) => s.trim()).filter(Boolean);
  let positive = false;
  let negative = false;
  for (const clause of clauses) {
    if (!pattern.test(clause) && !(allowYes && /^(yes|true|on|enabled)$/i.test(clause))) continue;
    if (NEGATIVE.test(clause)) negative = true;
    else positive = true;
  }
  if (positive && negative) return "unknown";
  if (positive) return "present";
  if (negative || /^(none|no|off|false|disabled|unencrypted|plaintext|public|anonymous|no auth)$/i.test(text.trim())) return "absent";
  return "unknown";
}

export const documented = (text: string, pattern: RegExp, allowYes = false) => controlState(text, pattern, allowYes) === "present";
