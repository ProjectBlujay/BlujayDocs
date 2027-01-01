// The light behind the top bar's current tab moves to the one clicked, a streak on its way. Each page has its own bar,
// so a page that came in during the move would cut it short: the page being left plays all of it first, a tenth of a
// second in which the next one is already being fetched. SiteHeader.astro writes this function's text into the page, to
// run before the first paint: it must use nothing from outside itself (tests/tab-glow.test.ts runs it that way).

/** Moves the light as a link to another tab is clicked, then opens it; and as a page opens from another tab by Back. */
export function moveTabGlow(): void {
    const storageKey = 'blujay-tab';
    const tabs = [...document.querySelectorAll<HTMLAnchorElement>('.site-header .site-tabs a')];
    const current = tabs.findIndex((tab) => tab.getAttribute('aria-current') === 'page');
    /** The tab the light is at, or on its way to. */
    let lit = current;
    let moves: Animation[] = [];
    const fetched = new Map<string, Promise<unknown>>();

    /** The tab the last page left the light at, with this one kept in its place. */
    function exchange(tab: number): number {
        try {
            const last = Number(sessionStorage.getItem(storageKey) ?? -1);
            sessionStorage.setItem(storageKey, String(tab));
            return last;
        } catch {
            // Storage is turned off: Back shows the light in place, as a first visit does.
            return -1;
        }
    }

    /** Plays the moves by the frame, each worth 20 ms at most: a browser that's busy for longer delays them. */
    function run(): void {
        const playing = moves;
        const end = (): void => {
            if (playing === moves) for (const move of playing) move.finish();
        };
        let last = performance.now();
        let played = 0;
        const step = (now: number): void => {
            if (playing !== moves || playing[0]?.playState === 'finished') return;

            played += Math.min(Math.max(now - last, 0), 20);
            last = now;
            if (played >= Number(playing[0]?.effect?.getComputedTiming().duration)) {
                end();
                return;
            }
            for (const move of playing) move.currentTime = played;
            requestAnimationFrame(step);
        };
        for (const move of playing) move.pause();
        requestAnimationFrame(step);
        // A tab in the background draws no frames, and the page still has to open.
        setTimeout(end, 500);
    }

    /** Plays the move from one tab to another, with the current tab's own light; nothing if it can't be seen. */
    function play(from: HTMLElement | undefined, to: HTMLElement | undefined): void {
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
        const duration = 90 + distance * 0.1;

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
        run();
    }

    /** As a page opens: a click's move is done, so this is for Back, and for an address typed in. */
    function arrive(): void {
        lit = current;
        play(tabs[exchange(current)], tabs[current]);
    }

    /** The address of the link an event is on and the tab it opens, if it's a page of this site's. */
    function linkOf(event: Event): { address: string; tab: number } | undefined {
        const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href]');
        if (!link || link.target || link.origin !== location.origin || !link.pathname.endsWith('/')) return undefined;

        // The last one it's under: every address is under the first, the home page's.
        const tab = tabs.findLastIndex((each) => link.pathname.startsWith(each.pathname));
        return tab === -1 ? undefined : { address: link.href, tab };
    }

    /** Has the browser download and keep a page, and ends when it's there, or can't be: opening it then shows why. */
    function fetchAhead(address: string): Promise<unknown> {
        const fetching =
            fetched.get(address) ??
            fetch(address)
                .then((page) => page.text())
                .catch(() => fetched.delete(address));
        fetched.set(address, fetching);
        return fetching;
    }

    arrive();
    addEventListener('pageshow', (event) => {
        if (event.persisted) arrive();
    });
    addEventListener('pointerover', (event) => {
        const link = linkOf(event);
        if (link && link.tab !== lit) fetchAhead(link.address);
    });
    addEventListener('click', (event) => {
        const link = linkOf(event);
        if (!link || event.defaultPrevented || event.button) return;
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;

        if (link.tab === lit) {
            // The second of a double click: the first one's move is still on its way.
            if (lit !== current && moves[0]?.playState !== 'finished') event.preventDefault();
            return;
        }

        const from = tabs[lit];
        lit = link.tab;
        exchange(lit);
        play(from, tabs[lit]);
        const [light] = moves;
        if (!light) return;

        event.preventDefault();
        // Both: a page opened halfway through its download may be downloaded again. A later click cancels this move.
        Promise.all([light.finished, fetchAhead(link.address)]).then(
            () => {
                if (light === moves[0]) location.assign(link.address);
            },
            () => undefined,
        );
    });
}
