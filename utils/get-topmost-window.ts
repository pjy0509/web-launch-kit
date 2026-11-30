import {getGlobal, GlobalLike} from "./get-global";

export function getTopmostWindow(): WindowProxy {
    const globalLike: GlobalLike = getGlobal();

    try {
        if (typeof globalLike.top !== 'undefined' && globalLike.top !== null && globalLike.top !== globalLike.window) {
            void globalLike.top.location.href;
            return globalLike.top;
        }
    } catch (_: unknown) {
    }

    return globalLike as unknown as WindowProxy;
}
