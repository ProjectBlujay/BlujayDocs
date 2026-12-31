// The engine's DebugOverlay demo, redrawn for the browser: a ring of turning triangles on a canvas, with the same
// settings, places and colors as Demos/BluImGui/DebugOverlay, changed by the same four controls. It draws only while
// it's on screen, and it starts paused for a reader who asks for less motion.

/** What the Scene pane changes, as the demo's SceneSettings. */
export interface RingSettings {
    /** Turns of the ring a second, each triangle's own twice that; below 0 it turns the other way. */
    readonly speed: number;
    readonly count: number;
    /** The first triangle's hue, 0 to 1; the rest spread evenly around the wheel. */
    readonly hue: number;
    readonly paused: boolean;
}

/** A triangle of the ring: its corners in pixels, the first one the brighter, and its two colors. */
export interface RingTriangle {
    readonly corners: readonly (readonly [number, number])[];
    readonly color: string;
    readonly tip: string;
}

const fullTurn = 2 * Math.PI;
// The demo's sizes, in halves of the view's height: how far a triangle is from the middle, and a corner from its own.
const ringRadius = 0.5;
const cornerRadius = 0.3;
// The longest step between two frames, in seconds, so a tab that was away doesn't leap.
const longestStep = 0.1;

/** A linear color value as the screen shows it, 0 to 255. */
function toScreen(linear: number): number {
    const value = Math.min(1, linear);
    return Math.round(255 * (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055));
}

/** A hue's color as the demo's HsvToRgb gives it, at a saturation of 0.7, made brighter by a factor. */
export function ringColor(hue: number, brighter = 1): string {
    const channel = (offset: number): number => {
        const place = (offset + (((hue % 1) + 1) % 1) * 6) % 6;
        return 1 - 0.7 * Math.max(0, Math.min(place, 4 - place, 1));
    };
    return `rgb(${[5, 3, 1].map((offset) => toScreen(channel(offset) * brighter)).join(' ')} / 0.78)`;
}

/** The ring's triangles in a view of a size, turned by an angle in radians. */
export function ringTriangles(settings: RingSettings, angle: number, width: number, height: number): RingTriangle[] {
    return Array.from({ length: settings.count }, (_, index) => {
        const share = index / settings.count;
        const place = angle + share * fullTurn;
        const middleX = width / 2 + (Math.sin(place) * ringRadius * height) / 2;
        const middleY = height / 2 - (Math.cos(place) * ringRadius * height) / 2;
        return {
            corners: [0, 1, 2].map((corner): [number, number] => {
                const turned = angle * 2 + (corner * fullTurn) / 3;
                return [
                    middleX + (Math.sin(turned) * cornerRadius * height) / 2,
                    middleY - (Math.cos(turned) * cornerRadius * height) / 2,
                ];
            }),
            color: ringColor(settings.hue + share),
            tip: ringColor(settings.hue + share, 1.6),
        };
    });
}

function drawRing(context: CanvasRenderingContext2D, triangles: readonly RingTriangle[]): void {
    context.clearRect(0, 0, context.canvas.width, context.canvas.height);
    for (const { corners, color, tip } of triangles) {
        const [first, second, third] = corners;
        if (!first || !second || !third) continue;

        // Bright at the first corner, its own color by the middle of the side across from it.
        const shade = context.createLinearGradient(...first, (second[0] + third[0]) / 2, (second[1] + third[1]) / 2);
        shade.addColorStop(0, tip);
        shade.addColorStop(1, color);
        context.fillStyle = shade;
        context.beginPath();
        context.moveTo(...first);
        context.lineTo(...second);
        context.lineTo(...third);
        context.fill();
    }
}

/** Runs each [data-ring] scene on the page: its canvas, its controls and its frame rate. */
export function setupRings(document: Document, window: Window): void {
    for (const scene of document.querySelectorAll<HTMLElement>('[data-ring]')) setupRing(scene, window);
}

function setupRing(scene: HTMLElement, window: Window): void {
    const canvas = scene.querySelector<HTMLCanvasElement>('[data-ring-view]');
    const context = canvas?.getContext('2d');
    const form = scene.querySelector('form');
    if (!canvas || !context || !form) return;

    const rate = scene.querySelector('[data-ring-rate]');
    const field = (name: string): HTMLInputElement => form.elements.namedItem(name) as HTMLInputElement;
    const read = (): RingSettings => ({
        speed: field('speed').valueAsNumber,
        count: field('count').valueAsNumber,
        hue: field('hue').valueAsNumber,
        paused: field('paused').checked,
    });

    let settings = read();
    let angle = 0;
    let before = 0;
    let frame = 0;
    let visible = false;
    let frameTime = 0;
    let rateShown = 0;

    const draw = (): void => {
        // Its tab is hidden, and a canvas without a size can't be copied.
        if (canvas.width === 0 || canvas.height === 0) return;

        drawRing(context, ringTriangles(settings, angle, canvas.width, canvas.height));
    };
    const run = (now: number): void => {
        const step = Math.min((now - before) / 1000, longestStep);
        before = now;
        angle = (angle + settings.speed * step * fullTurn) % fullTurn;
        draw();
        // Smoothed as the demo's Stats pane does, and written twice a second, so it can be read.
        frameTime += (step - frameTime) * 0.05;
        if (rate && now - rateShown > 500 && frameTime > 0) {
            rateShown = now;
            rate.textContent = `${Math.round(1 / frameTime)} frames a second`;
        }
        frame = window.requestAnimationFrame(run);
    };
    const update = (): void => {
        const running = visible && !settings.paused;
        if (running && frame === 0) {
            before = window.performance.now();
            frameTime ||= 1 / 60;
            frame = window.requestAnimationFrame(run);
        } else if (!running && frame !== 0) {
            window.cancelAnimationFrame(frame);
            frame = 0;
        }
        if (!running && rate) rate.textContent = settings.paused ? 'Paused' : '';
        if (!running) draw();
    };
    const show = (input: HTMLInputElement): void => {
        const output = form.querySelector(`output[for="${input.id}"]`);
        if (output) {
            const digits = Number(input.dataset.digits ?? 0);
            output.textContent = `${input.valueAsNumber.toFixed(digits)}${input.dataset.unit ?? ''}`;
        }
        const share = (input.valueAsNumber - Number(input.min)) / (Number(input.max) - Number(input.min));
        input.style.setProperty('--fill', `${(share * 100).toFixed(1)}%`);
    };

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) field('paused').checked = true;
    for (const input of form.querySelectorAll<HTMLInputElement>('input[type="range"]')) show(input);
    settings = read();
    form.addEventListener('input', (event) => {
        const input = event.target as HTMLInputElement;
        if (input.type === 'range') show(input);
        settings = read();
        update();
    });
    form.addEventListener('submit', (event) => event.preventDefault());

    new ResizeObserver(() => {
        // Two pixels a unit at most: more can't be told apart, and costs fill.
        const scale = Math.min(window.devicePixelRatio, 2);
        canvas.width = Math.round(canvas.clientWidth * scale);
        canvas.height = Math.round(canvas.clientHeight * scale);
        draw();
    }).observe(canvas);
    new IntersectionObserver(([entry]) => {
        visible = entry?.isIntersecting ?? false;
        update();
    }).observe(canvas);
}
