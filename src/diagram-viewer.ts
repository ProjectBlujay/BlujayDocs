// The diagram viewer: each figure the sync made around a Mermaid diagram gets a full-screen view with pan and zoom
// (the wheel, a drag, a pinch, buttons, and a reset), closed with Escape or its Close button. Without scripts the
// figure still shows the diagram and its source. The math is pure functions; setupDiagramViewers wires the page.

/** Where the diagram sits in the full-screen view: its scale and its offset in pixels. */
export interface View {
    readonly scale: number;
    readonly x: number;
    readonly y: number;
}

/** A point in the view's own pixels. */
export interface Point {
    readonly x: number;
    readonly y: number;
}

export const minimumScale = 0.2;
export const maximumScale = 8;
/** How much one zoom step (a button, or a wheel notch) scales by. */
export const zoomStep = 1.25;

/** A scale kept between the smallest and largest zoom. */
export function clampScale(scale: number): number {
    return Math.min(maximumScale, Math.max(minimumScale, scale));
}

/** The view zoomed by a factor around a point, which stays where it is on screen. */
export function zoomAround(view: View, factor: number, point: Point): View {
    const scale = clampScale(view.scale * factor);
    const applied = scale / view.scale;
    return { scale, x: point.x - (point.x - view.x) * applied, y: point.y - (point.y - view.y) * applied };
}

/** The view moved by a drag. */
export function panBy(view: View, dx: number, dy: number): View {
    return { ...view, x: view.x + dx, y: view.y + dy };
}

// A wheel event's delta in pixels for each of its modes (pixels, lines, pages), and the pixels of one mouse notch.
const pixelsPerDeltaUnit = [1, 100 / 3, 800] as const;
const pixelsPerNotch = 100;

/**
 * The zoom factor of a wheel event's vertical delta: one step a mouse notch, in or out, and a fraction of one for a
 * trackpad's many small deltas, so a pinch or a two-finger scroll zooms smoothly instead of leaping to the limit.
 */
export function wheelFactor(deltaY: number, deltaMode = 0): number {
    const pixels = deltaY * (pixelsPerDeltaUnit[deltaMode] ?? 1);
    return zoomStep ** (-pixels / pixelsPerNotch);
}

/** The distance between two pointers, for a pinch. */
export function distanceBetween(first: Point, second: Point): number {
    return Math.hypot(first.x - second.x, first.y - second.y);
}

/** The midpoint of two pointers, which a pinch zooms around. */
export function midpoint(first: Point, second: Point): Point {
    return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
}

/** The view that fits a diagram of a size inside a viewport of a size, centered, never above its natural size. */
export function fittedView(
    diagram: { width: number; height: number },
    viewport: { width: number; height: number },
): View {
    if (diagram.width <= 0 || diagram.height <= 0) return { scale: 1, x: 0, y: 0 };

    const scale = clampScale(Math.min(1, viewport.width / diagram.width, viewport.height / diagram.height));
    return {
        scale,
        x: (viewport.width - diagram.width * scale) / 2,
        y: (viewport.height - diagram.height * scale) / 2,
    };
}

function button(document: Document, label: string, text: string): HTMLButtonElement {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'diagram-button';
    element.setAttribute('aria-label', label);
    element.textContent = text;
    return element;
}

/** Opens a figure's diagram full screen in a modal dialog with pan and zoom. */
function openFullScreen(document: Document, figure: HTMLElement, opener: HTMLElement): void {
    const svg = figure.querySelector('svg');
    if (!svg) return;

    const dialog = document.createElement('dialog');
    // "diagram" too, so the theme's diagram colors reach the copy in the dialog.
    dialog.className = 'diagram diagram-dialog';
    dialog.setAttribute('aria-label', figure.getAttribute('aria-label') ?? 'Diagram');

    const toolbar = document.createElement('div');
    toolbar.className = 'diagram-dialog-toolbar';
    const zoomIn = button(document, 'Zoom in', '+');
    const zoomOut = button(document, 'Zoom out', '−');
    const reset = button(document, 'Reset the view', 'Reset');
    const close = button(document, 'Close', 'Close');
    toolbar.append(zoomIn, zoomOut, reset, close);

    const viewport = document.createElement('div');
    viewport.className = 'diagram-viewport';
    const stage = document.createElement('div');
    stage.className = 'diagram-stage';
    const copy = svg.cloneNode(true) as SVGSVGElement;
    const size = {
        width: Number.parseFloat(figure.style.getPropertyValue('--diagram-width')) || svg.viewBox.baseVal.width,
        height: Number.parseFloat(figure.style.getPropertyValue('--diagram-height')) || svg.viewBox.baseVal.height,
    };
    copy.setAttribute('width', String(size.width));
    copy.setAttribute('height', String(size.height));
    copy.style.maxWidth = 'none';
    stage.append(copy);
    viewport.append(stage);
    dialog.append(toolbar, viewport);
    document.body.append(dialog);

    let view: View = { scale: 1, x: 0, y: 0 };
    const show = (next: View): void => {
        view = next;
        stage.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
    };
    const center = (): Point => ({ x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 });
    const fit = (): void => show(fittedView(size, { width: viewport.clientWidth, height: viewport.clientHeight }));

    zoomIn.addEventListener('click', () => show(zoomAround(view, zoomStep, center())));
    zoomOut.addEventListener('click', () => show(zoomAround(view, 1 / zoomStep, center())));
    reset.addEventListener('click', fit);
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
        dialog.remove();
        opener.focus();
    });

    viewport.addEventListener(
        'wheel',
        (event) => {
            event.preventDefault();
            const bounds = viewport.getBoundingClientRect();
            const point = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
            show(zoomAround(view, wheelFactor(event.deltaY, event.deltaMode), point));
        },
        { passive: false },
    );

    // Pointers: one drags, two pinch.
    const pointers = new Map<number, Point>();
    let pinchDistance = 0;
    viewport.addEventListener('pointerdown', (event) => {
        viewport.setPointerCapture(event.pointerId);
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const [first, second] = [...pointers.values()];
        if (first && second) pinchDistance = distanceBetween(first, second);
    });
    viewport.addEventListener('pointermove', (event) => {
        const previous = pointers.get(event.pointerId);
        if (!previous) return;

        const current = { x: event.clientX, y: event.clientY };
        pointers.set(event.pointerId, current);
        const [first, second] = [...pointers.values()];
        if (first && second) {
            const distance = distanceBetween(first, second);
            const bounds = viewport.getBoundingClientRect();
            const middle = midpoint(first, second);
            if (pinchDistance > 0) {
                show(
                    zoomAround(view, distance / pinchDistance, { x: middle.x - bounds.left, y: middle.y - bounds.top }),
                );
            }

            pinchDistance = distance;
            return;
        }

        show(panBy(view, current.x - previous.x, current.y - previous.y));
    });
    const release = (event: PointerEvent): void => {
        pointers.delete(event.pointerId);
        pinchDistance = 0;
    };
    viewport.addEventListener('pointerup', release);
    viewport.addEventListener('pointercancel', release);

    dialog.showModal();
    fit();
    close.focus();
}

/** Brings every diagram figure on a page to life: its full-screen button shows, and a click on the diagram opens it too. */
export function setupDiagramViewers(document: Document): void {
    for (const figure of document.querySelectorAll<HTMLElement>('figure[data-diagram]')) {
        const expand = figure.querySelector<HTMLButtonElement>('[data-diagram-expand]');
        if (!expand) continue;

        expand.hidden = false;
        const open = (): void => openFullScreen(document, figure, expand);
        expand.addEventListener('click', open);

        // For the mouse and touch; the button beside it is the keyboard's.
        const canvas = figure.querySelector<HTMLElement>('.diagram-canvas');
        canvas?.toggleAttribute('data-opens', true);
        canvas?.addEventListener('click', open);
    }
}
