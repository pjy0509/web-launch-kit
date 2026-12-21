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

// IE 8–9's cross-origin request object; IE 10 moved CORS onto XMLHttpRequest.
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

export interface GlobalLike {
    navigator?: Navigator;
    document?: DocumentLike;
    window?: WindowProxy;
    top?: WindowProxy | null;
    localStorage?: Storage;
    sessionStorage?: Storage;
    fetch?: (input: string) => Promise<Response>;
    XMLHttpRequest?: typeof XMLHttpRequest;
    XDomainRequest?: XDomainRequestConstructor;
    cordova?: CordovaLike;
    Map?: MapLikeConstructor;
    showOpenFilePicker?: (options?: unknown) => Promise<FileSystemFileHandle[]>;
    showDirectoryPicker?: (options?: unknown) => Promise<FileSystemDirectoryHandle>;

    open?(url?: string | URL, target?: string, features?: string): WindowProxy | null;
}

export function getGlobal(): GlobalLike {
    if (typeof globalThis !== 'undefined') return globalThis as unknown as GlobalLike;
    if (typeof self !== 'undefined') return self as unknown as GlobalLike;
    if (typeof window !== 'undefined') return window as unknown as GlobalLike;
    if (typeof global !== 'undefined') return global as GlobalLike;

    return {};
}
