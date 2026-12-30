import { useEffect } from 'react';

const IDLE_MS = 2500;
/** Less than this is a finger settling, not a change of direction. */
const TURN_PX = 6;
const FOCUS_SCROLL_MS = 500;

/**
 * Slides a sticky bar out of the way while the page scrolls down, and back in
 * when it scrolls up. Left alone it goes again after a moment, unless it is in
 * use. In its own place at the top of the page it always shows.
 *
 * Written straight to the class list: this runs on every scroll event, and the
 * board should not re-render for it. `markRef` is an empty element just above
 * the bar, which tells where its own place is once it has stuck.
 */
export function useAutoHide(barRef, markRef) {
  useEffect(() => {
    const bar = barRef.current;
    const scroller = bar?.closest('.app__main');
    if (!scroller) return undefined;
    let last = scroller.scrollTop;
    let timer = 0;
    let focusedAt = -Infinity;

    const stuck = () =>
      getComputedStyle(bar).position === 'sticky'
      && markRef.current.getBoundingClientRect().top - scroller.getBoundingClientRect().top < (parseFloat(getComputedStyle(bar).top) || 0) - 1;
    const menuOpen = () => bar.querySelector('[aria-expanded="true"]') !== null;
    const inUse = () => menuOpen() || bar.contains(document.activeElement)
      || (matchMedia('(hover: hover)').matches && bar.matches(':hover'));

    function show() {
      bar.classList.remove('is-away');
      clearTimeout(timer);
      if (stuck()) timer = setTimeout(() => (inUse() ? show() : hide()), IDLE_MS);
    }
    function hide() {
      clearTimeout(timer);
      if (stuck()) bar.classList.add('is-away');
    }
    function onScroll(event) {
      if (event.target !== scroller) return;
      const isStuck = stuck();
      bar.classList.toggle('is-stuck', isStuck);
      const moved = scroller.scrollTop - last;
      if (isStuck && Math.abs(moved) < TURN_PX) return;
      last = scroller.scrollTop;
      if (!isStuck || moved < 0) show();
      else if (!menuOpen() && performance.now() - focusedAt > FOCUS_SCROLL_MS) hide();
    }
    function onFocus() {
      focusedAt = performance.now();
      show();
    }

    scroller.addEventListener('scroll', onScroll, { passive: true });
    bar.addEventListener('focusin', onFocus);
    bar.addEventListener('input', show);
    return () => {
      clearTimeout(timer);
      scroller.removeEventListener('scroll', onScroll);
      bar.removeEventListener('focusin', onFocus);
      bar.removeEventListener('input', show);
    };
  }, [barRef, markRef]);
}
