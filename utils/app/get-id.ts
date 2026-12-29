import LocaleKit from "web-locale-kit";
import {getGlobal, GlobalLike, MapLike, XDomainRequestConstructor, XDomainRequestLike} from "../common/get-global";
import {resolveRegion} from "./resolve-region";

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
const ID_CACHE_TTL: number = 1000 * 60 * 60;
const FAILURE_TTL: number = 1000 * 30;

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
        // Browser:     Safari and the Android Browser, in a private window
        // Version:     Safari < 11 (iOS < 11.0); no version is named for the Android Browser
        // Bug:         `localStorage` exists, but `setItem` throws.
        // Rationale:   From Safari 11 WebKit keeps it in memory instead.
        // Sources:     https://bugs.webkit.org/show_bug.cgi?id=157010
        //              https://raw.githubusercontent.com/Fyrd/caniuse/main/features-json/namevalue-storage.json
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
                    (GLOBAL.localStorage as Storage).setItem(toCacheKey(mode, query), getNow() + ID_CACHE_TTL + '|' + id);
                } catch (_: unknown) {
                    return;
                }
            }
        }
    }

    // Browser:     Internet Explorer, Chrome, Firefox and Safari before `Map`
    // Version:     IE ≤ 10, Chrome < 38, Firefox < 13, Safari < 8
    // Bug:         There is no `Map`, so the ids are kept in a plain object.
    // Rationale:   First versions with `Map` by MDN.
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v5.0.0/javascript/builtins/Map.json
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
                cache.set(toCacheKey(mode, query), getNow() + ID_CACHE_TTL + '|' + id);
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
            cache[toCacheKey(mode, query)] = getNow() + ID_CACHE_TTL + '|' + id;
        }
    }
})();

function isNotANumber(value: number): boolean {
    return value !== value;
}

function getNow(): number {
    // Browser:     Internet Explorer
    // Version:     v ≤ 8
    // Bug:         There is no `Date.now`.
    // Rationale:   MDN has it from IE 9. IE 8 cannot parse the getters in the bundle anyway.
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v5.0.0/javascript/builtins/Date.json
    //              https://raw.githubusercontent.com/mdn/browser-compat-data/v5.0.0/javascript/functions.json
    if (typeof Date.now !== 'undefined') return Date.now();
    return (new Date).getTime();
}

function parseJSON<T>(text: string): T | undefined {
    try {
        return JSON.parse(text);
    } catch (_: unknown) {
        return undefined;
    }
}

// A new XMLHttpRequest that can reach another origin, else `undefined`.
function createCrossOriginXHR(): XMLHttpRequest | undefined {
    const XHR: typeof XMLHttpRequest | undefined = GLOBAL.XMLHttpRequest;

    if (typeof XHR === 'undefined') return undefined;

    try {
        const xhr: XMLHttpRequest = new XHR();

        // Browser:     Internet Explorer
        // Version:     v ≤ 9
        // Bug:         `XMLHttpRequest` exists, but cannot reach another origin.
        // Rationale:   Microsoft gives `withCredentials` as the test. It came with CORS in IE 10.
        // Sources:     https://learn.microsoft.com/en-us/archive/blogs/ie/cors-for-xhr-in-ie10
        return 'withCredentials' in xhr ? xhr : undefined;
    } catch (_: unknown) {
        return undefined;
    }
}

// Blocking on purpose: `app()` looks an id up inside the gesture, which a slow asynchronous answer would outlive.
function requestSync<T>(xhr: XMLHttpRequest, url: string): T | undefined {
    try {
        xhr.open('GET', url, false);
        xhr.send();

        if (xhr.status >= 200 && xhr.status < 300) return parseJSON<T>(xhr.responseText);
    } catch (_: unknown) {
    }

    return undefined;
}

// Never rejects: a failure gives `undefined`.
function requestAsync<T>(url: string): Promise<T | undefined> {
    // Browser:     Internet Explorer; Chrome, Edge, Firefox and Safari before `fetch`
    // Version:     IE (all), Chrome < 42, Edge < 14, Firefox < 39, Safari < 10.1 (iOS < 10.3)
    // Bug:         There is no `fetch`, so XMLHttpRequest or XDomainRequest asks instead.
    // Rationale:   First versions with `fetch` by MDN.
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v5.0.0/api/_globals/fetch.json
    if (typeof GLOBAL.fetch === 'function') {
        return GLOBAL.fetch(url)
            .then(function (response: Response): Promise<T> | undefined {
                return response.ok ? response.json() : undefined;
            })
            .catch(function (_: unknown): undefined {
                return undefined;
            });
    }

    return new Promise<T | undefined>(function (resolve: (value: T | undefined) => void): void {
        try {
            const xhr: XMLHttpRequest | undefined = createCrossOriginXHR();

            if (typeof xhr !== 'undefined') {
                xhr.onreadystatechange = function (): void {
                    if (xhr.readyState !== 4) return;

                    resolve(xhr.status >= 200 && xhr.status < 300 ? parseJSON<T>(xhr.responseText) : undefined);
                };
                xhr.open('GET', url, true);
                xhr.send();

                return;
            }

            // Browser:     Internet Explorer
            // Version:     8 ≤ v ≤ 9
            // Bug:         Only `XDomainRequest` reaches another origin, and only with the scheme of the page.
            // Rationale:   Microsoft lists these limits. An http page cannot ask the https endpoints.
            // Sources:     https://learn.microsoft.com/en-us/archive/blogs/ieinternals/xdomainrequest-restrictions-limitations-and-workarounds
            const XDR: XDomainRequestConstructor | undefined = GLOBAL.XDomainRequest;

            if (typeof XDR !== 'undefined') {
                const xdr: XDomainRequestLike = new XDR();

                xdr.onload = function (): void {
                    resolve(parseJSON<T>(xdr.responseText));
                };
                xdr.onerror = xdr.ontimeout = function (): void {
                    resolve(undefined);
                };
                // Browser:     Internet Explorer
                // Version:     8 ≤ v ≤ 9
                // Bug:         Without an `onprogress` handler a request can be aborted, and no handler is called.
                // Rationale:   Reported for IE 9 alone. IE 8 gets the handler too, as no version is read.
                // Sources:     https://web.archive.org/web/20130122083436/http://social.msdn.microsoft.com/Forums/en-US/iewebdevelopment/thread/30ef3add-767c-4436-b8a9-f1ca19b4812e
                xdr.onprogress = function (): void {
                };
                xdr.open('GET', url);
                xdr.send();

                return;
            }
        } catch (_: unknown) {
        }

        resolve(undefined);
    });
}

// The language and the market for the Microsoft catalog, which refuses a request without a market.
function resolveMarket(language?: string, country?: string): [string, string] {
    let locale: string | undefined = language;

    if (typeof locale === 'undefined' && LocaleKit.language !== null) locale = LocaleKit.language;
    if (typeof locale === 'undefined') locale = 'en-US';

    const market: string | undefined = resolveRegion(locale, country);

    return [locale, typeof market === 'undefined' ? 'US' : market];
}

function resolveGetProductIdURL(packageFamilyName: string, locale: string, market: string): string {
    return 'https://displaycatalog.md.mp.microsoft.com/v7.0/products/lookup?value=' + encodeURIComponent(packageFamilyName) + '&market=' + encodeURIComponent(market) + '&languages=' + encodeURIComponent(locale) + '&alternateId=PackageFamilyName';
}

function resolveGetTrackIdURL(bundleId: string): string {
    return 'https://itunes.apple.com/lookup?bundleId=' + encodeURIComponent(bundleId);
}

function parseGetProductIdResponse(response: WindowsAppInfo | undefined): string | undefined {
    if (typeof response === 'undefined' || response === null) return undefined;

    let product: WindowsAppProduct | undefined | null = undefined;

    if (typeof response.Products !== 'undefined' && response.Products !== null) product = response.Products[0];
    else if (typeof response.Product !== 'undefined') product = response.Product;

    if (typeof product === 'undefined' || product === null || typeof product.ProductId !== 'string') return undefined;

    return product.ProductId;
}

function parseGetTrackIdResponse(response: IOSAndMacOSLookupAppInfo | undefined): string | undefined {
    if (typeof response === 'undefined' || response === null || typeof response.results === 'undefined' || response.results === null) return undefined;

    const result: IOSAndMacOSLookupAppResult | undefined = response.results[0];

    if (typeof result === 'undefined' || result === null || typeof result.trackId === 'undefined') return undefined;

    return '' + result.trackId;
}

// Lookups that gave no id, so that `app()` does not repeat its blocking lookup on every call.
// `MISSES`: the store has no such app. `FAILURES`: no usable answer, kept briefly and only against the blocking lookup.
const MISSES: Record<string, number> = Object.create(null);
const FAILURES: Record<string, number> = Object.create(null);

function isKept(expiries: Record<string, number>, mode: string, query: string): boolean {
    const key: string = toCacheKey(mode, query);
    const expiry: number | undefined = expiries[key];

    if (typeof expiry === 'undefined') return false;
    if (expiry >= getNow()) return true;

    delete expiries[key];

    return false;
}

function remember<R>(mode: string, query: string, response: R | undefined, parse: (response: R | undefined) => string | undefined): string | undefined {
    let id: string | undefined;

    try {
        id = parse(response);
    } catch (_: unknown) {
        id = undefined;
    }

    if (typeof id !== 'undefined') idCache.set(mode, query, id);
    else if (typeof response === 'undefined') FAILURES[toCacheKey(mode, query)] = getNow() + FAILURE_TTL;
    else MISSES[toCacheKey(mode, query)] = getNow() + ID_CACHE_TTL;

    return id;
}

function lookupSync<R>(mode: string, query: string, url: string, parse: (response: R | undefined) => string | undefined): string | undefined {
    const cached: string | undefined = idCache.get(mode, query);

    if (typeof cached !== 'undefined') return cached;
    if (isKept(MISSES, mode, query) || isKept(FAILURES, mode, query)) return undefined;

    const xhr: XMLHttpRequest | undefined = createCrossOriginXHR();

    // Browser:     Internet Explorer
    // Version:     v ≤ 9
    // Bug:         XMLHttpRequest cannot reach another origin, and XDomainRequest cannot block.
    // Rationale:   No miss is kept, so `utils.*` can still find the id by XDomainRequest.
    // Sources:     https://learn.microsoft.com/en-us/archive/blogs/ieinternals/xdomainrequest-restrictions-limitations-and-workarounds
    //              https://learn.microsoft.com/en-us/previous-versions/windows/internet-explorer/ie-developer/platform-apis/cc288116(v=vs.85)
    if (typeof xhr === 'undefined') return undefined;

    return remember<R>(mode, query, requestSync<R>(xhr, url), parse);
}

function lookupAsync<R>(mode: string, query: string, url: string, parse: (response: R | undefined) => string | undefined): Promise<string | undefined> {
    const cached: string | undefined = idCache.get(mode, query);

    if (typeof cached !== 'undefined') return Promise.resolve(cached);
    if (isKept(MISSES, mode, query)) return Promise.resolve(undefined);

    return requestAsync<R>(url).then(function (response: R | undefined): string | undefined {
        return remember<R>(mode, query, response, parse);
    });
}

// Kept per market, as a product can be listed in one market and not in another.
function productQuery(packageFamilyName: string, market: string): string {
    return market + ':' + packageFamilyName;
}

export function getProductId(packageFamilyName: string, language?: string, country?: string): string | undefined {
    const resolved: [string, string] = resolveMarket(language, country);

    return lookupSync<WindowsAppInfo>(PRODUCT_ID, productQuery(packageFamilyName, resolved[1]), resolveGetProductIdURL(packageFamilyName, resolved[0], resolved[1]), parseGetProductIdResponse);
}

export function getTrackId(bundleId: string): string | undefined {
    return lookupSync<IOSAndMacOSLookupAppInfo>(TRACK_ID, bundleId, resolveGetTrackIdURL(bundleId), parseGetTrackIdResponse);
}

export function getProductIdAsync(packageFamilyName: string, language?: string, country?: string): Promise<string | undefined> {
    const resolved: [string, string] = resolveMarket(language, country);

    return lookupAsync<WindowsAppInfo>(PRODUCT_ID, productQuery(packageFamilyName, resolved[1]), resolveGetProductIdURL(packageFamilyName, resolved[0], resolved[1]), parseGetProductIdResponse);
}

export function getTrackIdAsync(bundleId: string): Promise<string | undefined> {
    return lookupAsync<IOSAndMacOSLookupAppInfo>(TRACK_ID, bundleId, resolveGetTrackIdURL(bundleId), parseGetTrackIdResponse);
}
