// Resizable sidebar sizing, adapted from T3 Code's threadSidebarWidth (MIT, pingdotgg/t3code).
export const SIDEBAR_WIDTH_STORAGE_KEY = 'cpamc-sidebar-width';
export const SIDEBAR_DEFAULT_WIDTH = 16 * 16;
export const SIDEBAR_MIN_WIDTH = 13 * 16;
export const MAIN_CONTENT_MIN_WIDTH = 40 * 16;
export const SIDEBAR_KEYBOARD_STEP = 16;
// Dragging this far past the minimum collapses the sidebar to its icon rail.
export const SIDEBAR_COLLAPSE_DRAG_THRESHOLD = 64;

export function resolveSidebarMaximumWidth(viewportWidth: number): number {
  return Math.max(SIDEBAR_MIN_WIDTH, Math.floor(viewportWidth) - MAIN_CONTENT_MIN_WIDTH);
}

export function clampSidebarWidth(width: number, viewportWidth: number): number {
  return Math.round(
    Math.min(resolveSidebarMaximumWidth(viewportWidth), Math.max(SIDEBAR_MIN_WIDTH, width))
  );
}

export function parseStoredSidebarWidth(stored: string | null): number {
  if (stored === null) return SIDEBAR_DEFAULT_WIDTH;
  const width = Number(stored);
  return Number.isFinite(width) ? Math.max(SIDEBAR_MIN_WIDTH, width) : SIDEBAR_DEFAULT_WIDTH;
}

export function shouldCollapseFromDrag(rawWidth: number): boolean {
  return rawWidth < SIDEBAR_MIN_WIDTH - SIDEBAR_COLLAPSE_DRAG_THRESHOLD;
}

export type SidebarResizeKeyResult = { type: 'resize'; width: number } | { type: 'none' };

export function resolveSidebarResizeKey(
  key: string,
  width: number,
  viewportWidth: number
): SidebarResizeKeyResult {
  switch (key) {
    case 'ArrowLeft':
      return {
        type: 'resize',
        width: clampSidebarWidth(width - SIDEBAR_KEYBOARD_STEP, viewportWidth),
      };
    case 'ArrowRight':
      return {
        type: 'resize',
        width: clampSidebarWidth(width + SIDEBAR_KEYBOARD_STEP, viewportWidth),
      };
    case 'Home':
      return { type: 'resize', width: SIDEBAR_MIN_WIDTH };
    case 'End':
      return { type: 'resize', width: resolveSidebarMaximumWidth(viewportWidth) };
    default:
      return { type: 'none' };
  }
}
