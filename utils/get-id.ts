import LocaleKit, {type LocaleSubtags} from "web-locale-kit";
import {getGlobal, GlobalLike, MapLike} from "./get-global";

const GLOBAL: GlobalLike = getGlobal();

interface IdCache {
    get(mode: string, query: string): string | undefined;

    set(mode: string, query: string, id: string): void;
}

interface IOSAndMacOSLookupAppInfo {
    resultCount?: number;
    results?: IOSAndMacOSLookupAppResult[];
}

interface IOSAndMacOSLookupAppResult {
    trackId: number;
}

interface WindowsAppInfo {
    Products?: WindowsAppProduct[];
    Product?: WindowsAppProduct;
}

interface WindowsAppProduct {
    ProductId?: string;
}

const CACHE_PREFIX: string = 'web-launch-kit:';
const TRACK_ID = 'track-id';
const PRODUCT_ID = 'product-id';
const TRACK_ID_CACHE_TTL: number = 1000 * 60 * 60;
const ALPHA2_REGION_PATTERN: RegExp = /^[A-Z]{2}$/;

function toCacheKey(mode: string, query: string): string {
    return CACHE_PREFIX + mode + ':' + query;
}

const idCache: IdCache = (function (): IdCache {
    let supportsLocalStorage: boolean;

    try {
        if (typeof GLOBAL.localStorage === 'undefined' || GLOBAL.localStorage === null) {
            supportsLocalStorage = false;
        } else {
            const key: string = '__id_cache_test__';

            GLOBAL.localStorage.setItem(key, '');
            GLOBAL.localStorage.removeItem(key);

            supportsLocalStorage = true;
        }
    } catch (_: unknown) {
        // Safari Private Mode / Storage Disabled / Quota Exceeded
        supportsLocalStorage = false;
    }

    if (supportsLocalStorage) {
        return {
            get(mode: string, query: string): string | undefined {
                try {
                    const item: string | null = (GLOBAL.localStorage as Storage).getItem(toCacheKey(mode, query));

                    if (item == null) return undefined;

                    const split: string[] = item.split('|');

                    if (split.length !== 2) return undefined;

                    const expiry: number = +split[0];

                    if (isNotANumber(expiry) || expiry < getNow()) {
                        (GLOBAL.localStorage as Storage).removeItem(toCacheKey(mode, query));

                        return undefined;
                    }

                    return split[1];
                } catch (_: unknown) {
                    return undefined;
                }
            },

            set(mode: string, query: string, id: string): void {
                try {
                    (GLOBAL.localStorage as Storage).setItem(toCacheKey(mode, query), getNow() + TRACK_ID_CACHE_TTL + '|' + id);
                } catch (_: unknown) {
                    return;
                }
            }
        }
    }

    if (typeof GLOBAL.Map !== 'undefined') {
        const cache: MapLike<string, string | undefined> = new GLOBAL.Map<string, string | undefined>();

        return {
            get(mode: string, query: string): string | undefined {
                const item: string | undefined = cache.get(toCacheKey(mode, query));

                if (typeof item === 'undefined') return undefined;

                const split: string[] = item.split('|');

                if (split.length !== 2) return undefined;

                const expiry: number = +split[0];

                if (isNotANumber(expiry) || expiry < getNow()) {
                    cache.delete(toCacheKey(mode, query));

                    return undefined;
                }

                return split[1];
            },

            set(mode: string, query: string, id: string): void {
                cache.set(toCacheKey(mode, query), getNow() + TRACK_ID_CACHE_TTL + '|' + id);
            },
        }
    }

    const cache: Record<string, string | undefined> = Object.create(null);

    return {
        get(mode: string, query: string): string | undefined {
            const item: string | undefined = cache[toCacheKey(mode, query)];

            if (typeof item === 'undefined') return undefined;

            const split: string[] = item.split('|');

            if (split.length !== 2) return undefined;

            const expiry: number = +split[0];

            if (isNotANumber(expiry) || expiry < getNow()) {
                try {
                    delete cache[toCacheKey(mode, query)];
                } catch (_: unknown) {
                    cache[toCacheKey(mode, query)] = undefined;
                }

                return undefined;
            }

            return split[1];
        },

        set(mode: string, query: string, id: string): void {
            cache[toCacheKey(mode, query)] = getNow() + TRACK_ID_CACHE_TTL + '|' + id;
        }
    }
})();

function isNotANumber(value: number): boolean {
    return value !== value;
}

function getNow(): number {
    if (typeof Date.now !== 'undefined') return Date.now();
    return (new Date).getTime();
}

function requestGet<T>(url: string, async: true): Promise<T | undefined>;
function requestGet<T>(url: string, async?: false): T | undefined;
function requestGet<T>(url: string, async: boolean = false): Promise<T | undefined> | (T | undefined) {
    if (typeof GLOBAL.fetch === 'function' && async) {
        return GLOBAL.fetch(url)
            .then(function (response: Response): Promise<any> {
                return response.json();
            })
            .catch(function (_: unknown): void {
                return undefined;
            });
    } else {
        try {
            const xhr: XMLHttpRequest = new XMLHttpRequest();

            xhr.open('GET', url, async);
            xhr.send();

            const status: number = xhr.status;

            if (status >= 200 && status < 300) return JSON.parse(xhr.response);
            return undefined;
        } catch (_: unknown) {
            return undefined;
        }
    }
}

/**
 * Resolves the [languages, market] pair for the Microsoft display-catalog lookup.
 *
 * Caller-provided values win outright — `country` as the market, `language` as the
 * catalog language. Whatever is missing is filled from the other side and then the
 * environment: a missing market comes from the region of `language` (explicit region
 * subtag first, then the likely region via `LocaleKit.maximize` — which degrades to
 * plain parsing below `Intl.Locale`, IE 9–11 included), then from the detected
 * `LocaleKit.language` the same way. Only alpha-2 regions qualify as markets — the
 * catalog does not take UN M49 codes like `419`. `en-US` / `US` is the last resort,
 * matching the API's own default storefront.
 */
function resolveMarket(language?: string, country?: string): [string, string] {
    let locale: string | undefined = language;
    let market: string | undefined;

    if (typeof country !== 'undefined' && ALPHA2_REGION_PATTERN.test(country.toUpperCase())) market = country.toUpperCase();

    if (typeof market === 'undefined') {
        const source: string | undefined = typeof locale !== 'undefined'
            ? locale
            : (LocaleKit.language === null ? undefined : LocaleKit.language);

        if (typeof source !== 'undefined') {
            const maximized: LocaleSubtags | null = LocaleKit.maximize(source);

            if (maximized !== null && maximized.region !== null && ALPHA2_REGION_PATTERN.test(maximized.region)) market = maximized.region;
        }
    }

    if (typeof locale === 'undefined' && LocaleKit.language !== null) locale = LocaleKit.language;

    if (typeof locale === 'undefined') locale = 'en-US';
    if (typeof market === 'undefined') market = 'US';

    return [locale, market];
}

function resolveGetProductIdURL(packageFamilyName: string, language?: string, country?: string): string {
    const resolved: [string, string] = resolveMarket(language, country);
    const locale: string = resolved[0];
    const market: string = resolved[1];

    return 'https://displaycatalog.md.mp.microsoft.com/v7.0/products/lookup?value=' + encodeURIComponent(packageFamilyName) + '&market=' + encodeURIComponent(market) + '&languages=' + encodeURIComponent(locale) + '&alternateId=PackageFamilyName';
}

function resolveGetTrackIdURL(bundleId: string): string {
    return 'https://itunes.apple.com/lookup?bundleId=' + encodeURIComponent(bundleId);
}

function parseGetProductIdResponse(response: WindowsAppInfo | undefined): string | undefined {
    if (typeof response === 'undefined') return undefined;

    let product: WindowsAppProduct | undefined | null = undefined;

    if (typeof response.Products !== 'undefined') product = response.Products[0];
    else if (typeof response.Product !== 'undefined') product = response.Product;

    if (typeof product === 'undefined' || product === null) return undefined;

    return product.ProductId;
}

function parseGetTrackIdResponse(response: IOSAndMacOSLookupAppInfo | undefined): string | undefined {
    if (typeof response === 'undefined' || typeof response.results === 'undefined') return undefined;

    const results: IOSAndMacOSLookupAppResult[] = response.results;

    if (results.length === 0) return undefined;

    const result: IOSAndMacOSLookupAppResult = results[0];

    if (typeof result === 'undefined') return undefined;

    return '' + result.trackId;
}

export function getProductId(packageFamilyName: string, language?: string, country?: string): string | undefined {
    const cache: string | undefined = idCache.get(PRODUCT_ID, packageFamilyName);

    if (typeof cache !== 'undefined') return cache;

    try {
        const productId: string | undefined = parseGetProductIdResponse(requestGet<WindowsAppInfo>(resolveGetProductIdURL(packageFamilyName, language, country)));

        if (typeof productId === 'undefined') return undefined;

        idCache.set(PRODUCT_ID, packageFamilyName, productId);

        return productId;
    } catch (_: unknown) {
        return undefined;
    }
}

export function getTrackId(bundleId: string): string | undefined {
    const cache: string | undefined = idCache.get(TRACK_ID, bundleId);

    if (typeof cache !== 'undefined') return cache;

    try {
        const trackId: string | undefined = parseGetTrackIdResponse(requestGet<IOSAndMacOSLookupAppInfo>(resolveGetTrackIdURL(bundleId)));

        if (typeof trackId === 'undefined') return undefined;

        idCache.set(TRACK_ID, bundleId, trackId);

        return trackId;
    } catch (_: unknown) {
        return undefined;
    }
}

export function getProductIdAsync(packageFamilyName: string, language?: string, country?: string): Promise<string | undefined> {
    const cache: string | undefined = idCache.get(PRODUCT_ID, packageFamilyName);

    if (typeof cache !== 'undefined') return Promise.resolve(cache);

    try {
        return requestGet<WindowsAppInfo>(resolveGetProductIdURL(packageFamilyName, language, country), true)
            .then(parseGetProductIdResponse)
            .then(function (productId: string | undefined): string | undefined {
                if (typeof productId === 'undefined') return undefined;

                idCache.set(PRODUCT_ID, packageFamilyName, productId);

                return productId;
            });
    } catch (_: unknown) {
        return Promise.resolve(undefined);
    }
}

export function getTrackIdAsync(bundleId: string): Promise<string | undefined> {
    const cache: string | undefined = idCache.get(TRACK_ID, bundleId);

    if (typeof cache !== 'undefined') return Promise.resolve(cache);

    try {
        return requestGet<IOSAndMacOSLookupAppInfo>(resolveGetTrackIdURL(bundleId), true)
            .then(parseGetTrackIdResponse)
            .then(function (trackId: string | undefined): string | undefined {
                if (typeof trackId === 'undefined') return undefined;

                idCache.set(TRACK_ID, bundleId, trackId);

                return trackId;
            });
    } catch (_: unknown) {
        return Promise.resolve(undefined);
    }
}
