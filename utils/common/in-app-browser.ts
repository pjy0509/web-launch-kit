import PlatformKit from "web-platform-kit";
import {isOlder} from "./version";

// The user agents of Android in-app browsers, each with the version of the app. By default Messenger calls itself Facebook, with its own version.
export const FACEBOOK_PATTERN: RegExp = /fb_iab\/fb4a;fbav\/([\d.]+)/i;
export const MESSENGER_PATTERN: RegExp = /fb_iab\/orca-android;fbav\/([\d.]+)/i;
export const INSTAGRAM_PATTERN: RegExp = /\binstagram ([\d.]+)/i;
export const THREADS_PATTERN: RegExp = /\bbarcelona[ \/]([\d.]+)/i;

// Whether the app is of the version given with its pattern or later. `undefined` if the user agent names none of them.
export function isInAppBrowserSince(versions: [RegExp, string][]): boolean | undefined {
    for (let i: number = 0; i < versions.length; i++) {
        const matched: RegExpExecArray | null = versions[i][0].exec(PlatformKit.userAgent);

        if (matched !== null) return !isOlder(matched[1], versions[i][1]);
    }

    return undefined;
}

// TikTok on Android: the global build, the one for Asia, and both names of TikTok Lite.
export function isTikTokAndroid(): boolean {
    return PlatformKit.os.name === 'android' && /musical_ly(?:.+app_?version\/|_)[\w.]+|\btrill_[\d.]+|\bappname\/musically_go\b|ultralite app_version\/[\w.]+/i.test(PlatformKit.userAgent);
}
