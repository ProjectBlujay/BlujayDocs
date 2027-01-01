// Places in the engine's code: the engine's repository is private, so the sync turns a link to a line of it into a small
// button (data-source) that stays out of the sentence's way. Pointed at or reached by the keyboard, it shows the whole
// path and line on a card; clicked or tapped, it copies them. The card looks and is placed as the API names' card is.
import { placeCard, showDelay } from './api-cards.ts';

/** Gives every source place on a page its card, and its click. */
export function setupSourcePlaces(document: Document, window: Window): void {
    const places = [...document.querySelectorAll<HTMLButtonElement>('button.source-place')];
    if (places.length === 0) return;

    const pathText = document.createElement('code');
    const hint = document.createElement('span');
    hint.className = 'source-card-hint';
    hint.setAttribute('role', 'status');
    const card = document.createElement('div');
    card.className = 'api-card source-card';
    card.hidden = true;
    card.append(pathText, hint);
    document.body.append(card);

    let timer: ReturnType<typeof setTimeout> | undefined;
    const hide = (): void => {
        clearTimeout(timer);
        card.classList.remove('is-open');
        card.hidden = true;
    };
    const show = (place: HTMLButtonElement, text: string): void => {
        clearTimeout(timer);
        pathText.textContent = place.dataset.source ?? '';
        // Shown before it's measured, and before its text changes: a hidden card has no size, and isn't read out.
        card.hidden = false;
        hint.textContent = text;
        const { clientWidth, clientHeight } = document.documentElement;
        const spot = placeCard(
            place.getBoundingClientRect(),
            { width: card.offsetWidth, height: card.offsetHeight },
            { width: clientWidth, height: clientHeight },
        );
        card.style.left = `${spot.left}px`;
        card.style.top = `${spot.top}px`;
        card.classList.toggle('is-above', spot.above);
        card.classList.add('is-open');
    };
    const copy = async (place: HTMLButtonElement): Promise<void> => {
        clearTimeout(timer);
        try {
            await window.navigator.clipboard.writeText(place.dataset.source ?? '');
            show(place, 'Copied');
        } catch {
            // The browser refused, or the page isn't on a secure address: the path is on the card to read.
            show(place, "Couldn't copy");
        }
    };

    for (const place of places) {
        const showSoon = (): void => {
            clearTimeout(timer);
            timer = setTimeout(() => show(place, 'Click to copy'), showDelay);
        };
        place.addEventListener('mouseenter', showSoon);
        place.addEventListener('focus', showSoon);
        place.addEventListener('mouseleave', hide);
        place.addEventListener('blur', hide);
        place.addEventListener('click', () => copy(place));
    }

    // A tap elsewhere puts the card away on a touch screen, which has no pointer to leave with.
    document.addEventListener('pointerdown', hide);
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') hide();
    });
    window.addEventListener('scroll', hide, { passive: true, capture: true });
    window.addEventListener('resize', hide);
}
