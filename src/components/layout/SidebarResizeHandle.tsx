import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MIN_WIDTH,
  clampSidebarWidth,
  resolveSidebarMaximumWidth,
  resolveSidebarResizeKey,
  shouldCollapseFromDrag,
} from '@/utils/sidebarWidth';

interface SidebarResizeHandleProps {
  width: number;
  collapsed: boolean;
  onResize: (width: number) => void;
  onResizeEnd: (width: number) => void;
  onCollapsedChange: (collapsed: boolean) => void;
  onDraggingChange: (dragging: boolean) => void;
}

interface DragState {
  pointerId: number;
  startX: number;
  startWidth: number;
  width: number;
  collapsed: boolean;
}

// Edge rail modelled on T3 Code's SidebarRail: drag to resize, drag far left to collapse,
// double-click to reset, arrow/Home/End keys for keyboard resizing.
export function SidebarResizeHandle({
  width,
  collapsed,
  onResize,
  onResizeEnd,
  onCollapsedChange,
  onDraggingChange,
}: SidebarResizeHandleProps) {
  const { t } = useTranslation();
  const dragRef = useRef<DragState | null>(null);
  const viewportWidth = typeof window === 'undefined' ? 1440 : window.innerWidth;

  const finishDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    onDraggingChange(false);
    if (!drag.collapsed) onResizeEnd(drag.width);
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const startWidth = collapsed ? SIDEBAR_MIN_WIDTH : width;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth,
      width: startWidth,
      collapsed,
    };
    onDraggingChange(true);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const rawWidth = drag.startWidth + event.clientX - drag.startX;
    const nextCollapsed = shouldCollapseFromDrag(rawWidth);
    if (nextCollapsed !== drag.collapsed) {
      drag.collapsed = nextCollapsed;
      onCollapsedChange(nextCollapsed);
    }
    if (!nextCollapsed) {
      drag.width = clampSidebarWidth(rawWidth, window.innerWidth);
      onResize(drag.width);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onCollapsedChange(!collapsed);
      return;
    }
    if (collapsed) return;
    const result = resolveSidebarResizeKey(event.key, width, window.innerWidth);
    if (result.type === 'none') return;
    event.preventDefault();
    onResize(result.width);
    onResizeEnd(result.width);
  };

  const handleDoubleClick = () => {
    const reset = clampSidebarWidth(SIDEBAR_DEFAULT_WIDTH, window.innerWidth);
    onCollapsedChange(false);
    onResize(reset);
    onResizeEnd(reset);
  };

  return (
    <div
      className="sidebar-resize-handle"
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={t('sidebar.resize')}
      aria-valuemin={SIDEBAR_MIN_WIDTH}
      aria-valuemax={resolveSidebarMaximumWidth(viewportWidth)}
      aria-valuenow={collapsed ? SIDEBAR_MIN_WIDTH : width}
      title={t('sidebar.resize_hint')}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onLostPointerCapture={finishDrag}
      onDoubleClick={handleDoubleClick}
      onKeyDown={handleKeyDown}
    />
  );
}
