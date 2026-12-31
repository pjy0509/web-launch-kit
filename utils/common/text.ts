import {isURL} from "./type-guards";

// A comma or a full-width one. As a character it would read as another on a page that is not UTF-8.
const SEPARATOR_PATTERN: RegExp = new RegExp('\\s*[,' + String.fromCharCode(0xFF0C) + ']\\s*');

export function stripURL<T>(value: T): (T extends URL ? string : T) {
    return isURL(value) ? value.toString() as T extends URL ? string : T : value as Exclude<T, URL>;
}

// `decodeURIComponent` throws on a malformed sequence, where Android decodes the rest.
export function decodeASCII(value: string): string {
    return value.replace(/%([0-7][\da-f])/gi, function (_: string, code: string): string {
        return String.fromCharCode(parseInt(code, 16));
    });
}

export function isWebURL(url: string): boolean {
    return /^https?:\/\//i.test(url);
}

export function appendURLParameter(url: string, parameter: string): string {
    const index: number = url.indexOf('#');
    const base: string = index === -1 ? url : url.substring(0, index);
    const hash: string = index === -1 ? '' : url.substring(index);

    return base + (base.indexOf('?') === -1 ? '?' : '&') + parameter + hash;
}

// `encodeURIComponent` throws on half a surrogate pair (a text cut inside an emoji), so the half becomes U+FFFD.
function toWellFormed(value: string): string {
    return value.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, function (match: string): string {
        return match.length === 2 ? match : String.fromCharCode(0xFFFD);
    });
}

export function escapeURIComponentString(value: string): string {
    return encodeURIComponent(toWellFormed(value))
        .replace(/[!'()*]/g, function (char: string): string {
            return '%' + char.charCodeAt(0).toString(16);
        });
}

export function toArray(value: string | string[] | undefined): string[] {
    return typeof value === 'undefined' ? [] : typeof value === 'string' ? [value] : value;
}

export function joining<T>(values: ArrayLike<T>, mapfn: ((value: T) => string) | undefined = undefined, separator: string = ','): string {
    const length: number = values.length;
    let result: string = '';

    for (let i: number = 0; i < length; i++) {
        if (i !== 0) result += separator;

        if (typeof mapfn !== 'undefined') result += mapfn(values[i]);
        else result += values[i];
    }

    return result;
}

export function tokenize(string: string): string[] {
    if (string === '') return [];

    return string
        .split(SEPARATOR_PATTERN)
        .filter(function (string: string): boolean {
            return string !== '';
        });
}
