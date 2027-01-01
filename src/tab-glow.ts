// The light behind the top bar's current tab moves to the one clicked, a streak on its way. It leaves at the click, on the
// page the reader is leaving, so the bar answers before the next page has loaded; that page takes the move up where it
// was, or finds it done. SiteHeader.astro writes this function's text into the page, to run before the first paint: it
// must use nothing from outside itself (tests/tab-glow.test.ts runs it that way).

/** Moves the light as a link to another tab is clicked, and as a page opens from another tab without one (Back). */
export function moveTabGlow(): void {
    const storageKey = 'blujay-tab';
    const tabs = [...document.querySelectorAll<HTMLAnchorElement>('.site-header .site-tabs a')];
    const current = tabs.findIndex((tab) => tab.getAttribute('aria-current') === 'page');
    /** The tab the light is at, or on its way to. */
    let lit = current;
    /** The tab it left at the last click. */
    let left = current;
    let moves: Animation[] = [];

    /** Keeps the tab the light comes from for the next page, and how many milliseconds of its move have played. */
    function remember(tab: number, played = 0): void {
        try {
            sessionStorage.setItem(storageKey, JSON.stringify({ tab, played }));
        } catch {
            // Storage is turned off: the next page shows its light in place, as on a first visit.
        }
    }

    function recall(): { tab: number; played: number } {
        try {
            return JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') ?? { tab: -1, played: 0 };
        } catch {
            return { tab: -1, played: 0 };
        }
    }

    /** Plays the move from one tab to another, from so many milliseconds into it. The light is the current tab's own. */
    function play(from: HTMLElement | undefined, to: HTMLElement | undefined, elapsed: number): void {
        for (const move of moves) move.cancel();
        moves = [];
        const owner = tabs[current];
        if (!owner || !from || !to || from === to) return;
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

        const place = (tab: HTMLElement): { middle: number; width: number } => {
            const box = tab.getBoundingClientRect();
            return {
                middle: box.left + box.width / 2,
                width: Number.parseFloat(getComputedStyle(tab, '::before').width),
            };
        };
        // A phone hides the first tab, and in the docs all of them: nothing to move from or to.
        if (from.getBoundingClientRect().width === 0 || to.getBoundingClientRect().width === 0) return;

        const home = place(owner);
        const start = place(from);
        const end = place(to);
        const distance = Math.abs(end.middle - start.middle);
        const duration = 150 + distance * 0.15;
        if (elapsed >= duration) return;

        const pose = (middle: number, width: number, tall: number): string =>
            `translateX(${middle - home.middle}px) scale(${width / home.width}, ${tall})`;
        const streak = pose((start.middle + end.middle) / 2, end.width + distance * 0.6, 0.65);
        const isLeaving = to !== owner;
        const options: KeyframeAnimationOptions = { duration, fill: isLeaving ? 'forwards' : 'none' };
        const light = { ...options, pseudoElement: '::before' };
        const bright = { color: 'var(--blujay-text-strong)', textShadow: '0 0 8px var(--blujay-glow-strong)' };
        const quiet = { color: 'var(--blujay-text-quiet)', textShadow: 'none' };
        moves = [
            owner.animate(
                [
                    { transform: pose(start.middle, start.width, 1), easing: 'cubic-bezier(0.4, 0.2, 0.8, 0.8)' },
                    { transform: streak, offset: 0.4, easing: 'cubic-bezier(0.2, 0.6, 0.3, 1)' },
                    { transform: pose(end.middle, end.width, 1) },
                ],
                light,
            ),
            from.animate([bright, quiet], options),
        ];
        // The clicked tab lights its name at once, and gives up the faint light it had under the pointer.
        if (isLeaving) moves.push(to.animate([bright, bright], options), to.animate([{ opacity: 0 }], light));
        for (const move of moves) move.currentTime = elapsed;
    }

    /** As a page opens: takes up a click's move where the last page left it, or plays all of it after no click. */
    function arrive(): void {
        const { tab, played } = recall();
        lit = current;
        remember(current);
        play(tabs[tab], tabs[current], played);
    }

    arrive();
    addEventListener('pageshow', (event) => {
        if (event.persisted) arrive();
    });
    // What has played, not the time since the click: a page on its way out stands still while the next one's styles load.
    addEventListener('pagehide', () => {
        const played = moves[0]?.currentTime;
        if (lit !== current && typeof played === 'number') remember(left, played);
    });
    addEventListener('click', (event) => {
        const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href]');
        if (!link || link.target || link.origin !== location.origin || !link.pathname.endsWith('/')) return;
        if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
            return;

        // The last one it's under: every address is under the first, the home page's.
        const next = tabs.findLastIndex((tab) => link.pathname.startsWith(tab.pathname));
        if (next === -1 || next === lit) return;

        left = lit;
        lit = next;
        remember(next);
        play(tabs[left], tabs[next], 0);
    });
}
