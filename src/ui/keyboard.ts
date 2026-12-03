// iPhone keyboard vs. the fixed bottom bars (Leo, Dec 3 2026): after typing a weight, iOS can leave the tab bar, dock
// and bottom fade drawn where the keyboard's top edge was (mid-screen). While a text field has focus they are hidden
// (`data-kb` on <html>); they come back only once the keyboard has fully closed, so iOS draws them fresh in place.
import { resetWindowScroll } from "./scroller";

const TYPING = (el: Element | null) =>
  !!el && (el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable)
    || (el instanceof HTMLInputElement && !["checkbox", "radio", "range", "button", "submit", "file", "color"].includes(el.type)));

/** Watch focus and the visual viewport; returns a cleanup. */
export function watchKeyboard(): () => void {
  const root = document.documentElement, vv = window.visualViewport;
  let timer = 0, tries = 0;
  const closed = () => !vv || vv.height >= window.innerHeight * 0.9;
  const show = () => {
    window.clearTimeout(timer);
    if (TYPING(document.activeElement)) return;
    // Wait for the keyboard to finish closing (at most ~1.5 s)
    if (!closed() && tries++ < 12) { timer = window.setTimeout(show, 120); return; }
    delete root.dataset.kb;
    // iOS may have scrolled the window to show the field: put it back (the page scrolls in #app-scroll)
    resetWindowScroll();
  };
  const onIn = (e: FocusEvent) => { if (TYPING(e.target as Element)) { window.clearTimeout(timer); root.dataset.kb = ""; } };
  const onOut = () => { window.clearTimeout(timer); tries = 0; timer = window.setTimeout(show, 60); };
  const onVV = () => { if (root.dataset.kb !== undefined) onOut(); };
  document.addEventListener("focusin", onIn);
  document.addEventListener("focusout", onOut);
  vv?.addEventListener("resize", onVV);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("focusin", onIn);
    document.removeEventListener("focusout", onOut);
    vv?.removeEventListener("resize", onVV);
    delete root.dataset.kb;
  };
}
