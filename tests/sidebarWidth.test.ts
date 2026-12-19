import { describe, expect, test } from 'bun:test';
import {
  MAIN_CONTENT_MIN_WIDTH,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_KEYBOARD_STEP,
  SIDEBAR_MIN_WIDTH,
  clampSidebarWidth,
  parseStoredSidebarWidth,
  resolveSidebarMaximumWidth,
  resolveSidebarResizeKey,
  shouldCollapseFromDrag,
} from '@/utils/sidebarWidth';

describe('sidebar width', () => {
  test('maximum leaves room for the main content minimum', () => {
    expect(resolveSidebarMaximumWidth(1440)).toBe(1440 - MAIN_CONTENT_MIN_WIDTH);
    expect(resolveSidebarMaximumWidth(700)).toBe(SIDEBAR_MIN_WIDTH);
  });

  test('clamps between minimum and viewport-derived maximum', () => {
    expect(clampSidebarWidth(100, 1440)).toBe(SIDEBAR_MIN_WIDTH);
    expect(clampSidebarWidth(300.4, 1440)).toBe(300);
    expect(clampSidebarWidth(5000, 1440)).toBe(1440 - MAIN_CONTENT_MIN_WIDTH);
  });

  test('parses stored width with defaults for missing or invalid values', () => {
    expect(parseStoredSidebarWidth(null)).toBe(SIDEBAR_DEFAULT_WIDTH);
    expect(parseStoredSidebarWidth('garbage')).toBe(SIDEBAR_DEFAULT_WIDTH);
    expect(parseStoredSidebarWidth('320')).toBe(320);
    expect(parseStoredSidebarWidth('10')).toBe(SIDEBAR_MIN_WIDTH);
  });

  test('collapses only when dragged well past the minimum', () => {
    expect(shouldCollapseFromDrag(SIDEBAR_MIN_WIDTH - 10)).toBe(false);
    expect(shouldCollapseFromDrag(SIDEBAR_MIN_WIDTH - 100)).toBe(true);
  });

  test('keyboard resizing steps and jumps within bounds', () => {
    expect(resolveSidebarResizeKey('ArrowRight', 256, 1440)).toEqual({
      type: 'resize',
      width: 256 + SIDEBAR_KEYBOARD_STEP,
    });
    expect(resolveSidebarResizeKey('ArrowLeft', SIDEBAR_MIN_WIDTH, 1440)).toEqual({
      type: 'resize',
      width: SIDEBAR_MIN_WIDTH,
    });
    expect(resolveSidebarResizeKey('Home', 400, 1440)).toEqual({
      type: 'resize',
      width: SIDEBAR_MIN_WIDTH,
    });
    expect(resolveSidebarResizeKey('End', 256, 1440)).toEqual({
      type: 'resize',
      width: 1440 - MAIN_CONTENT_MIN_WIDTH,
    });
    expect(resolveSidebarResizeKey('a', 256, 1440)).toEqual({ type: 'none' });
  });
});
