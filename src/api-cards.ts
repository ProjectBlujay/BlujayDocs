// Hover cards for API names: a page's first mention of a documented name links its reference entry, and the sync puts
// the entry's signature, brief and module on the link (data-api-*). Pointed at or reached by the keyboard, after a
// short delay, the link shows a small glass card with them and "Open reference". It closes on Escape, on leaving, and
// on scroll. Only where a pointer can hover: on a touch screen the links are plain links. The card's placement is pure
// math, below; setupApiCards wires the page.

/** A box on screen, in CSS pixels. */
export interface Box {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
}

/** Where the card goes: its top-left corner, and whether it sits above its link. */
export interface Placement {
    readonly left: number;
    readonly top: number;
    readonly above: boolean;
}

/** What a card shows, read from its link. */
export interface CardData {
    readonly signature: string;
    readonly brief: string;
    readonly module: string;
    readonly href: string;
}

/** How long a pointer or the focus rests on a link before its card shows, and how long the card waits to close. */
export const showDelay = 350;
export const hideDelay = 160;
/** The space between a link and its card, and between the card and the viewport's edges. */
export const gap = 8;

/**
 * The card's place beside its link: below it when it fits there or when there's more room below, above it otherwise;
 * lined up with the link's left edge; and kept inside the viewport on every side.
 */
export function placeCard(
    link: Box,
    card: { width: number; height: number },
    viewport: { width: number; height: number },
): Placement {
    const roomBelow = viewport.height - (link.top + link.height) - gap;
    const roomAbove = link.top - gap;
    const above = card.height + gap > roomBelow && roomAbove > roomBelow;
    const wantedTop = above ? link.top - gap - card.height : link.top + link.height + gap;
    const clamp = (value: number, size: number, limit: number): number =>
        Math.max(gap, Math.min(value, limit - size - gap));

    return {
        left: clamp(link.left, card.width, viewport.width),
        top: clamp(wantedTop, card.height, viewport.height),
        above,
    };
}

/** A card's data from its link's attributes, or undefined if the link carries none. */
export function cardDataOf(
    attributes: { readonly [name: string]: string | undefined },
    href: string,
): CardData | undefined {
    const signature = attributes.apiSignature;
    if (!signature) return undefined;

    return { signature, brief: attributes.apiBrief ?? '', module: attributes.apiModule ?? '', href };
}

function makeCard(document: Document): HTMLElement {
    const card = document.createElement('div');
    card.className = 'api-card';
    card.id = 'api-card';
    card.hidden = true;
    card.innerHTML =
        '<pre class="api-card-signature"><code></code></pre><p class="api-card-brief"></p>' +
        '<div class="api-card-footer"><span class="api-card-module"></span><a class="api-card-open">Open reference</a></div>';
    document.body.append(card);
    return card;
}

/** Gives every API link on a page its hover card, where the device can hover. */
export function setupApiCards(document: Document, window: Window): void {
    const links = [...document.querySelectorAll<HTMLAnchorElement>('a.api-link')];
    if (links.length === 0 || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    const card = makeCard(document);
    const fill = (data: CardData): void => {
        const signature = card.querySelector('code');
        const brief = card.querySelector<HTMLElement>('.api-card-brief');
        const module = card.querySelector<HTMLElement>('.api-card-module');
        const open = card.querySelector<HTMLAnchorElement>('.api-card-open');
        if (signature) signature.textContent = data.signature;
        if (brief) {
            brief.textContent = data.brief;
            brief.hidden = data.brief === '';
        }

        if (module) module.textContent = data.module;
        if (open) open.href = data.href;
    };
    let owner: HTMLAnchorElement | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const hide = (): void => {
        clearTimeout(timer);
        card.hidden = true;
        owner?.removeAttribute('aria-describedby');
        owner = undefined;
    };
    const show = (link: HTMLAnchorElement): void => {
        const data = cardDataOf(link.dataset, link.href);
        if (!data) return;

        fill(data);
        card.hidden = false;
        const bounds = link.getBoundingClientRect();
        const place = placeCard(
            { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height },
            { width: card.offsetWidth, height: card.offsetHeight },
            { width: window.innerWidth, height: window.innerHeight },
        );
        card.style.left = `${place.left}px`;
        card.style.top = `${place.top}px`;
        card.classList.toggle('is-above', place.above);
        owner = link;
        link.setAttribute('aria-describedby', card.id);
    };
    const later = (action: () => void, delay: number): void => {
        clearTimeout(timer);
        timer = setTimeout(action, delay);
    };

    for (const link of links) {
        const open = (): void => later(() => show(link), showDelay);
        link.addEventListener('mouseenter', open);
        link.addEventListener('focus', open);
        link.addEventListener('mouseleave', () => later(hide, hideDelay));
        link.addEventListener('blur', () => later(hide, hideDelay));
    }

    card.addEventListener('mouseenter', () => clearTimeout(timer));
    card.addEventListener('mouseleave', () => later(hide, hideDelay));
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') hide();
    });
    window.addEventListener('scroll', hide, { passive: true, capture: true });
}
