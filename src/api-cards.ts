// Hover cards for API names: a page's first mention of a documented name links its reference entry, and the sync puts
// the entry's signature, brief and module on the link (data-api-*). Pointed at or reached by the keyboard, after a
// short delay, the link shows a small glass card with them and "Open reference". It closes on Escape, on leaving, on
// scroll and on resize. Only where a pointer can hover: on a touch screen the links are plain links. The card's
// placement is pure math, below; setupApiCards wires the page.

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

/** The theme property that holds how long the card takes to fade in or out (0ms under reduced motion). */
export const fadeProperty = '--blujay-card-fade';

/** A CSS time ("170ms", "0.17s") in milliseconds; anything else is no time, so the card shows and hides at once. */
export function durationOf(value: string): number {
    const [, amount = '', unit = ''] = /^\s*([\d.]+)(ms|s)\s*$/.exec(value) ?? [];
    const time = Number.parseFloat(amount);
    if (!Number.isFinite(time)) return 0;

    return unit === 's' ? time * 1000 : time;
}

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

/** The card, and its parts that change with each link. */
interface CardParts {
    readonly card: HTMLElement;
    readonly signature: HTMLElement;
    readonly brief: HTMLElement;
    readonly moduleName: HTMLElement;
    readonly openLink: HTMLAnchorElement;
}

function element<Tag extends keyof HTMLElementTagNameMap>(
    document: Document,
    tag: Tag,
    className: string,
    ...children: Node[]
): HTMLElementTagNameMap[Tag] {
    const made = document.createElement(tag);
    made.className = className;
    made.append(...children);
    return made;
}

function makeCard(document: Document): CardParts {
    const signature = document.createElement('code');
    const brief = element(document, 'p', 'api-card-brief');
    const moduleName = element(document, 'span', 'api-card-module');
    const openLink = element(document, 'a', 'api-card-open');
    openLink.textContent = 'Open reference';
    // The API link goes to the same place, and the card closes as the focus leaves it, so its link takes no tab stop.
    openLink.tabIndex = -1;

    const card = element(
        document,
        'div',
        'api-card',
        element(document, 'pre', 'api-card-signature', signature),
        brief,
        element(document, 'div', 'api-card-footer', moduleName, openLink),
    );
    card.id = 'api-card';
    card.setAttribute('role', 'tooltip');
    card.hidden = true;
    document.body.append(card);
    return { card, signature, brief, moduleName, openLink };
}

/** Gives every API link on a page its hover card, where the device can hover. */
export function setupApiCards(document: Document, window: Window): void {
    const links = [...document.querySelectorAll<HTMLAnchorElement>('a.api-link')];
    if (links.length === 0 || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    const parts = makeCard(document);
    const { card } = parts;
    let owner: HTMLAnchorElement | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let fading: ReturnType<typeof setTimeout> | undefined;

    // The card's states: hidden; shown ("is-open", faded in); and fading out ("is-closing", still on screen but
    // letting the pointer through), until its fade time ends. The theme's CSS draws the fades from the classes.
    const finishHiding = (): void => {
        card.classList.remove('is-closing');
        card.hidden = true;
    };
    const hide = (): void => {
        clearTimeout(timer);
        owner?.removeAttribute('aria-describedby');
        owner = undefined;
        if (card.hidden || card.classList.contains('is-closing')) return;

        card.classList.remove('is-open');
        const fadeTime = durationOf(window.getComputedStyle(card).getPropertyValue(fadeProperty));
        if (fadeTime <= 0) {
            finishHiding();
            return;
        }

        card.classList.add('is-closing');
        fading = setTimeout(finishHiding, fadeTime);
    };
    const show = (link: HTMLAnchorElement): void => {
        const data = cardDataOf(link.dataset, link.href);
        if (!data) return;

        // Moving straight from one link to the next never runs hide, so the last owner lets go of the card here.
        owner?.removeAttribute('aria-describedby');
        parts.signature.textContent = data.signature;
        parts.brief.textContent = data.brief;
        parts.brief.hidden = data.brief === '';
        parts.moduleName.textContent = data.module;
        parts.openLink.href = data.href;

        // A show during the fade-out takes the card back from where it is: the fade reverses, nothing hides it.
        clearTimeout(fading);
        card.classList.remove('is-closing');

        // Shown before it's measured: a hidden card has no size. The viewport leaves out the scrollbars.
        card.hidden = false;
        const bounds = link.getBoundingClientRect();
        const place = placeCard(
            { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height },
            { width: card.offsetWidth, height: card.offsetHeight },
            { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight },
        );
        card.style.left = `${place.left}px`;
        card.style.top = `${place.top}px`;
        card.classList.toggle('is-above', place.above);
        owner = link;
        link.setAttribute('aria-describedby', card.id);

        // Measuring above laid the card out at its starting point, so adding the class now fades it in from there.
        card.classList.add('is-open');
    };
    const later = (action: () => void, delay: number): void => {
        clearTimeout(timer);
        timer = setTimeout(action, delay);
    };

    for (const link of links) {
        const showSoon = (): void => later(() => show(link), showDelay);
        link.addEventListener('mouseenter', showSoon);
        link.addEventListener('focus', showSoon);
        link.addEventListener('mouseleave', () => later(hide, hideDelay));
        link.addEventListener('blur', () => later(hide, hideDelay));
    }

    card.addEventListener('mouseenter', () => clearTimeout(timer));
    card.addEventListener('mouseleave', () => later(hide, hideDelay));
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') hide();
    });
    window.addEventListener('scroll', hide, { passive: true, capture: true });
    window.addEventListener('resize', hide);
}
