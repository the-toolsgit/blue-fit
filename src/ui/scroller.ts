// The page scrolls inside the app's own container (#app-scroll), not the window (Leo, Dec 3 2026): on iPhone, a
// scrolled window let iOS draw the fixed tab bar, dock and fade in the wrong place (mid-screen after the keyboard,
// at the top after a share sheet). The window itself never scrolls.
export const scroller = (): HTMLElement =>
  document.getElementById("app-scroll") ?? (document.scrollingElement as HTMLElement) ?? document.documentElement;

/** Put the window back at the top if iOS scrolled it (e.g. to show a focused field above the keyboard). */
export function resetWindowScroll() {
  if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
}
