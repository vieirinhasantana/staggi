import { getCurrentWindow } from "@tauri-apps/api/window";

const INTERACTIVE_SELECTOR =
  "input, textarea, button, a, select, label, option, [role='button'], [role='menuitem'], [role='tab'], .no-drag, [data-no-drag], pre, code, table, .select-text, .cursor-text, .cursor-pointer";

/**
 * Initiates native OS window dragging only after the pointer moves past a 4px threshold.
 * Prevents Win32 synchronous modal move-loop stalls (WM_ENTERSIZEMOVE) on normal clicks,
 * focus changes, and scroll wheel interactions on Windows WebView2.
 */
export function startThresholdWindowDrag(e: MouseEvent) {
  if (e.button !== 0) return;
  const target = e.target as HTMLElement | null;
  if (!target || target.closest(INTERACTIVE_SELECTOR)) {
    return;
  }

  const startX = e.screenX;
  const startY = e.screenY;
  let draggingStarted = false;

  const cleanup = () => {
    window.removeEventListener("mousemove", onMouseMove, true);
    window.removeEventListener("mouseup", onMouseUp, true);
  };

  const onMouseMove = (moveEvt: MouseEvent) => {
    if (draggingStarted) return;
    if ((moveEvt.buttons & 1) === 0) {
      cleanup();
      return;
    }
    const dx = moveEvt.screenX - startX;
    const dy = moveEvt.screenY - startY;
    if (dx * dx + dy * dy >= 16) {
      draggingStarted = true;
      cleanup();
      getCurrentWindow()
        .startDragging()
        .catch(() => {});
    }
  };

  const onMouseUp = () => {
    cleanup();
  };

  window.addEventListener("mousemove", onMouseMove, true);
  window.addEventListener("mouseup", onMouseUp, true);
}
