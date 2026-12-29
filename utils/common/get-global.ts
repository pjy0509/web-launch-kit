declare const global: unknown;

export interface CordovaInAppBrowserLike {
    open(url?: string | URL, target?: string, features?: string): WindowProxy | null;
}

export interface CordovaLike {
    InAppBrowser?: CordovaInAppBrowserLike;
}

export interface MapLike<K, V> {
    get(key: K): V | undefined;

    has(key: K): boolean;

    set(key: K, value: V): this;

    delete(key: K): boolean;
}

export interface MapLikeConstructor {
    new<K, V>(): MapLike<K, V>;
}

// Needed in Internet Explorer 8 and 9 only: see requestAsync in get-id.ts.
export interface XDomainRequestLike {
    onload: (() => void) | null;
    onerror: (() => void) | null;
    ontimeout: (() => void) | null;
    onprogress: (() => void) | null;
    readonly responseText: string;

    open(method: string, url: string): void;

    send(): void;
}

export interface XDomainRequestConstructor {
    new(): XDomainRequestLike;
}

export interface DocumentLike extends Document {
    webkitVisibilityState?: 'hidden' | 'visible';
    mozVisibilityState?: 'hidden' | 'visible';
    msVisibilityState?: 'hidden' | 'visible';
    webkitHidden?: boolean;
    mozHidden?: boolean;
    msHidden?: boolean;
}

// `navigator.webkitTemporaryStorage` of Chromium.
export interface TemporaryStorageLike {
    queryUsageAndQuota(success: (usage: number, quota: number) => void, error: () => void): void;
}

// An entry of `navigator.getInstalledRelatedApps()`.
export interface RelatedApplicationLike {
    platform?: string;
    id?: string;
}

export interface NavigatorLike extends Navigator {
    webkitTemporaryStorage?: TemporaryStorageLike;

    getInstalledRelatedApps?(): Promise<RelatedApplicationLike[]>;
}

export interface GlobalLike {
    navigator?: NavigatorLike;
    document?: DocumentLike;
    window?: WindowProxy;
    top?: WindowProxy | null;
    localStorage?: Storage;
    sessionStorage?: Storage;
    indexedDB?: IDBFactory;
    event?: Event | null;
    fetch?: (input: string) => Promise<Response>;
    XMLHttpRequest?: typeof XMLHttpRequest;
    XDomainRequest?: XDomainRequestConstructor;
    cordova?: CordovaLike;
    SecurityPolicyViolationEvent?: unknown;
    Map?: MapLikeConstructor;
    HTMLStyleElement?: typeof HTMLStyleElement;
    showOpenFilePicker?: (options?: unknown) => Promise<FileSystemFileHandle[]>;
    showDirectoryPicker?: (options?: unknown) => Promise<FileSystemDirectoryHandle>;

    open?(url?: string | URL, target?: string, features?: string): WindowProxy | null;
}

export function getGlobal(): GlobalLike {
    // Browser:     Internet Explorer; Chrome, Edge, Firefox, Safari and Node before `globalThis`
    // Version:     IE (all), Chrome < 71, Edge < 79, Firefox < 65, Safari < 12.1 (iOS < 12.2), Node < 12
    // Bug:         There is no `globalThis`, so `self`, `window` or Node's `global` is taken.
    // Rationale:   First versions with `globalThis` by MDN.
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v5.0.0/javascript/builtins/globals.json
    if (typeof globalThis !== 'undefined') return globalThis as unknown as GlobalLike;
    if (typeof self !== 'undefined') return self as unknown as GlobalLike;
    if (typeof window !== 'undefined') return window as unknown as GlobalLike;
    if (typeof global !== 'undefined') return global as GlobalLike;

    return {};
}
