// The pictures of the demos that draw something, taken from their own windows by scripts/capture-demos.ts, by demo
// name. A demo without one shows its code alone.
import type { ImageMetadata } from 'astro';

const files = import.meta.glob<ImageMetadata>('../assets/demos/*.webp', { eager: true, import: 'default' });

/** A demo's picture, or undefined when it has none. */
export function captureOf(name: string): ImageMetadata | undefined {
    return files[`../assets/demos/${name}.webp`];
}

/** What a demo's picture shows, for its alt text. */
export const captureAlt: Readonly<Record<string, string>> = {
    Triangle: "The Triangle demo's window: one triangle, its corners red, green and blue, blended across it.",
    DebugOverlay:
        "The DebugOverlay demo's window: a ring of colored triangles, with BluImGui's Scene pane over it holding " +
        'the speed, triangle count, hue and pause controls.',
    SystemMonitor:
        "SystemMonitor in a terminal: its sort buttons and uptime, the CPU panel's total, graph and a meter per core, " +
        'the memory panel, and the process list sorted by CPU.',
};
