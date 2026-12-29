export const isURL: (value: unknown) => value is URL = createTypeGuard<URL>('URL');

export const isDOMException: (value: unknown) => value is DOMException = createTypeGuard<DOMException>('DOMException');

export const isArray: (value: unknown) => value is Array<unknown> = createTypeGuard<Array<unknown>>('Array');

export const isPromise: (value: unknown) => value is Promise<unknown> = createTypeGuard<Promise<unknown>>('Promise');

const isHTMLInputElement: (value: unknown) => value is HTMLInputElement = createTypeGuard<HTMLInputElement>('HTMLInputElement');

function createTypeGuard<T>(tag: string): (value: unknown) => value is T {
    return function (value: unknown): value is T {
        return Object.prototype.toString.call(value) === '[object ' + tag + ']';
    }
}

export function isThenable(value: unknown): value is PromiseLike<unknown> {
    if ((typeof value !== 'object' && typeof value !== 'function') || value === null) return false;

    const maybe: {then?: unknown} = value;

    return typeof maybe.then === 'function';
}

export function isHTMLInputElementLike(value: unknown): value is HTMLInputElement {
    if (isHTMLInputElement(value)) return true;

    // Browser:     Internet Explorer
    // Version:     v ≤ 8
    // Bug:         `Object.prototype.toString` gives "[object Object]" for a DOM element.
    // Rationale:   lodash 3 draws the same line at IE 9. IE 8 cannot parse the getters in the bundle anyway.
    // Sources:     https://raw.githubusercontent.com/lodash/lodash/3.0.0/lodash.src.js
    //              https://raw.githubusercontent.com/mdn/browser-compat-data/v5.0.0/javascript/functions.json
    const maybe: HTMLInputElement = value as HTMLInputElement;

    return typeof maybe === 'object'
        && maybe !== null
        && maybe.nodeType === 1
        && typeof maybe.tagName === 'string'
        && maybe.tagName.toUpperCase() === 'INPUT';
}
