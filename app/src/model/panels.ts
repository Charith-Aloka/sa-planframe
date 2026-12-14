/** Keep a usable canvas; on small windows Details opens as a closable drawer. Preferences remain unchanged. */
export function panelLayout(windowWidth: number, left: number, right: number) {
  const room = Math.max(0, windowWidth - 48);
  const overlay = right > 0 && room < (left ? 180 : 0) + 280 + 320;
  const rightWidth = right ? Math.min(right, Math.max(280, room - (left ? 180 : 0) - 320), room) : 0;
  const leftWidth = left ? Math.min(left, Math.max(180, room - (overlay ? 0 : rightWidth) - 320), room) : 0;
  return { left: leftWidth, right: rightWidth, overlay };
}
