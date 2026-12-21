import LocaleKit, {type LocaleSubtags} from "web-locale-kit";

// Stores take ISO 3166 alpha-2 countries only: not alpha-3 ('KOR') or UN M49 areas ('419').
const ALPHA2_REGION_PATTERN: RegExp = /^[A-Z]{2}$/;

/**
 * The store country for both the web store URL and the Microsoft catalog market:
 * `country` when it is alpha-2, else the region of `language` or its likely region
 * (`LocaleKit.maximize`), else `undefined`.
 */
export function resolveRegion(language?: string, country?: string): string | undefined {
    if (typeof country === 'string' && ALPHA2_REGION_PATTERN.test(country.toUpperCase())) return country.toUpperCase();
    if (typeof language !== 'string') return undefined;

    const maximized: LocaleSubtags | null = LocaleKit.maximize(language);

    if (maximized !== null && maximized.region !== null && ALPHA2_REGION_PATTERN.test(maximized.region)) return maximized.region;

    return undefined;
}
