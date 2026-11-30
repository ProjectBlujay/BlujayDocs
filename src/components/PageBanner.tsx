// The banner above a page, as Unreal's docs have it: the path to the page, its title, its one-line summary and its
// module's status. Rendered to HTML at build time; it runs no script in the browser.
import type { ReactElement } from 'react';
import type { Crumb } from '../breadcrumbs.ts';

export interface PageBannerProps {
    readonly crumbs: readonly Crumb[];
    readonly title: string;
    /** The id Starlight's "On this page" links its first entry to. */
    readonly titleId: string;
    readonly summary: string | undefined;
    readonly status: string | undefined;
    /** The engine's logo beside the title, on the home page alone; the title names it, so it's decorative. */
    readonly logo?: string | undefined;
}

export function PageBanner({ crumbs, title, titleId, summary, status, logo }: PageBannerProps): ReactElement {
    const text = (
        <>
            {crumbs.length > 0 && (
                <nav className="breadcrumbs" aria-label="Breadcrumbs">
                    <ol>
                        {crumbs.map((crumb) => (
                            <li key={`${crumb.label}-${crumb.href}`}>
                                <a href={crumb.href}>{crumb.label}</a>
                            </li>
                        ))}
                    </ol>
                </nav>
            )}
            <div className="page-banner-title">
                <h1 id={titleId}>{title}</h1>
                {status && <span className={`status-badge status-${status.toLowerCase()}`}>{status}</span>}
            </div>
            {summary && <p className="page-banner-summary">{summary}</p>}
        </>
    );
    if (!logo) return <div className="page-banner">{text}</div>;

    return (
        <div className="page-banner has-logo">
            <img className="page-banner-logo" src={logo} alt="" width={96} height={96} />
            <div className="page-banner-text">{text}</div>
        </div>
    );
}
