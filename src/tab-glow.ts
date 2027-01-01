// The light behind the top bar's current tab springs to it from the tab the reader was on: it crouches, stretches into a
// streak on its way, and lands with a small bounce. Every tab is a page of its own, so the page arrived at plays it all,
// from the tab kept in the session's storage. SiteHeader.astro writes this function's text into the page, to run before
// the first paint: it must use nothing from outside itself (tests/tab-glow.test.ts runs it that way).

/** Plays the light's move from the last page's tab to this one's, now and when the browser brings the page back. */
export function springTabGlow(): void {
    const storageKey = 'blujay-tab';

    function spring(): void {
        const tabs = [...document.querySelectorAll<HTMLElement>('.site-header .site-tabs a')];
        const current = tabs.findIndex((tab) => tab.getAttribute('aria-current') === 'page');
        let last = -1;
        try {
            last = Number(sessionStorage.getItem(storageKey) ?? -1);
            sessionStorage.setItem(storageKey, String(current));
        } catch {
            // Storage is turned off: the light is just there, as on a first visit.
        }

        const from = tabs[last];
        const to = tabs[current];
        if (!from || !to || from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

        // A phone hides the first tab, and in the docs all of them: nothing to move from or to.
        const start = from.getBoundingClientRect();
        const end = to.getBoundingClientRect();
        if (start.width === 0 || end.width === 0) return;

        const distance = start.left + start.width / 2 - (end.left + end.width / 2);
        const width = start.width / end.width;
        const streak = 1 + (Math.abs(distance) * 0.7) / end.width;
        const overshoot = -5 * Math.sign(distance);
        const timing = { duration: 380 + Math.abs(distance) * 0.3 };
        const pose = (x: number, wide: number, tall: number): string => `translateX(${x}px) scale(${wide}, ${tall})`;
        to.animate(
            [
                { offset: 0, transform: pose(distance, width, 1), easing: 'ease-out' },
                {
                    offset: 0.14,
                    transform: pose(distance, width * 0.78, 1.15),
                    easing: 'cubic-bezier(0.5, 0, 0.8, 0.5)',
                },
                {
                    offset: 0.38,
                    transform: pose(distance * 0.5, streak, 0.62),
                    easing: 'cubic-bezier(0.2, 0.5, 0.4, 1)',
                },
                { offset: 0.62, transform: pose(overshoot, 0.8, 1.2), easing: 'ease-in-out' },
                { offset: 0.82, transform: pose(0, 1.07, 0.93), easing: 'ease-in-out' },
                { offset: 1, transform: 'none' },
            ],
            { ...timing, pseudoElement: '::before' },
        );

        // The names change as the light leaves one and reaches the other.
        const lit = getComputedStyle(to).color;
        const unlit = { color: getComputedStyle(from).color, textShadow: 'none' };
        from.animate(
            [{ color: lit }, { color: lit, offset: 0.14 }, { color: unlit.color, offset: 0.45 }, unlit],
            timing,
        );
        to.animate([unlit, { ...unlit, offset: 0.35 }, { color: lit, offset: 0.62 }, {}], timing);
    }

    spring();
    addEventListener('pageshow', (event) => {
        if (event.persisted) spring();
    });
}
