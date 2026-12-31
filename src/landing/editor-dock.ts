// What makes the Editor panes on the landing pages work: the dock's tabs, the log's level buttons, logger list and
// search, and a floating pane's drag by its title. The markup is EditorDock.astro's. Each works as it does in the Editor.

/** A line of the log, as its filters see it. */
export interface LogLine {
    readonly level: string;
    readonly logger: string;
    readonly text: string;
}

/** What the log shows: the levels switched on, one logger or all of them (""), and the words searched for. */
export interface LogFilter {
    readonly levels: ReadonlySet<string>;
    readonly logger: string;
    readonly search: string;
}

/** Whether a filter shows a line: every word has to be in it, and no word that starts with a minus. */
export function matchesLog(line: LogLine, filter: LogFilter): boolean {
    if (!filter.levels.has(line.level) || (filter.logger && line.logger !== filter.logger)) return false;

    const text = `${line.logger} ${line.text}`.toLowerCase();
    return filter.search
        .toLowerCase()
        .split(/\s+/)
        .filter((word) => word && word !== '-')
        .every((word) => (word.startsWith('-') ? !text.includes(word.slice(1)) : text.includes(word)));
}

/** The tab an arrow, Home or End key goes to from one of a number of tabs, or undefined for any other key. */
export function tabAfterKey(key: string, index: number, count: number): number | undefined {
    if (key === 'ArrowRight') return (index + 1) % count;
    if (key === 'ArrowLeft') return (index - 1 + count) % count;
    if (key === 'Home') return 0;
    if (key === 'End') return count - 1;

    return undefined;
}

/** Wires every dock on the page. */
export function setupDocks(document: Document): void {
    for (const dock of document.querySelectorAll<HTMLElement>('[data-dock]')) {
        setupTabs(dock);
        setupLog(dock);
        for (const pane of dock.querySelectorAll<HTMLElement>('[data-floating]')) setupDrag(pane);
    }
}

function setupTabs(dock: HTMLElement): void {
    const tabs = [...dock.querySelectorAll<HTMLElement>('[role="tab"]')];
    const panels = [...dock.querySelectorAll<HTMLElement>('[role="tabpanel"]')];
    const select = (index: number): void => {
        tabs.forEach((tab, place) => {
            tab.setAttribute('aria-selected', String(place === index));
            tab.tabIndex = place === index ? 0 : -1;
        });
        panels.forEach((panel, place) => {
            panel.hidden = place !== index;
        });
    };

    tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => select(index));
        tab.addEventListener('keydown', (event) => {
            const next = tabAfterKey(event.key, index, tabs.length);
            if (next === undefined) return;

            event.preventDefault();
            select(next);
            tabs[next]?.focus();
        });
    });
}

function setupLog(dock: HTMLElement): void {
    const bar = dock.querySelector<HTMLFormElement>('[data-log-filter]');
    const none = dock.querySelector<HTMLElement>('[data-log-none]');
    if (!bar || !none) return;

    const rows = [...dock.querySelectorAll<HTMLElement>('[data-log-line]')].map((row) => ({
        row,
        line: { level: row.dataset.level ?? '', logger: row.dataset.logger ?? '', text: row.textContent ?? '' },
    }));
    const update = (): void => {
        const values = new FormData(bar);
        const filter: LogFilter = {
            levels: new Set(values.getAll('level').map(String)),
            logger: String(values.get('logger') ?? ''),
            search: String(values.get('search') ?? ''),
        };
        let shown = 0;
        for (const { row, line } of rows) {
            row.hidden = !matchesLog(line, filter);
            if (!row.hidden) shown += 1;
        }
        none.hidden = shown > 0;
    };

    bar.addEventListener('input', update);
    bar.addEventListener('submit', (event) => event.preventDefault());
}

function setupDrag(pane: HTMLElement): void {
    const title = pane.querySelector<HTMLElement>('[data-floating-title]');
    const room = pane.parentElement;
    if (!title || !room) return;

    title.addEventListener('pointerdown', (down) => {
        if (down.button !== 0) return;

        const start = { x: down.clientX - pane.offsetLeft, y: down.clientY - pane.offsetTop };
        const move = (event: PointerEvent): void => {
            const left = Math.min(Math.max(event.clientX - start.x, 0), room.clientWidth - pane.offsetWidth);
            const top = Math.min(Math.max(event.clientY - start.y, 0), room.clientHeight - pane.offsetHeight);
            pane.style.inset = `${top}px auto auto ${left}px`;
        };
        const stop = (): void => title.removeEventListener('pointermove', move);
        title.setPointerCapture(down.pointerId);
        title.addEventListener('pointermove', move);
        title.addEventListener('pointerup', stop, { once: true });
        title.addEventListener('pointercancel', stop, { once: true });
    });
}
