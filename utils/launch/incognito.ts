import {getGlobal, GlobalLike} from "../common/get-global";
import {isFirefoxAndroid} from "../common/version";

const GLOBAL: GlobalLike = getGlobal();

// Whether this is a private tab of Firefox. Asked only where `isPrivateQuestionLost()` is `true`, and `false` until Firefox answers.
export let INCOGNITO: boolean = false;

// Whether `market://`, fired after the address of an app, takes the place of Firefox's question for that app.
export function isPrivateQuestionLost(): boolean {
    // Browser:     Firefox (Android), private tabs
    // Version:     44 ≤ v < 111
    // Bug:         Firefox asks before it opens the app, and `market://` a second later makes that one for Google Play.
    // Rationale:   Up to 43 it does not ask, from 111 it drops an address that comes while it asks. Run on 58 to 111, not on 43, 44.
    // Sources:     https://bugzilla.mozilla.org/show_bug.cgi?id=1173147
    //              https://github.com/mozilla-mobile/firefox-android/blob/fenix-v111.0/android-components/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksFeature.kt#L112-L118
    //              https://github.com/mozilla-mobile/android-components/blob/v48.0.11/components/feature/app-links/src/main/java/mozilla/components/feature/app/links/AppLinksFeature.kt#L60-L71
    return isFirefoxAndroid('44.0') && !isFirefoxAndroid('111.0');
}

export function readPrivate(): void {
    // Browser:     Firefox (Android)
    // Version:     44 ≤ v < 111
    // Bug:         No API tells a private tab. Its sign is that IndexedDB refuses every request with `InvalidStateError`.
    // Rationale:   Read in each version 44–68 and 79–110. It works on http pages too, where no other sign was found from 79 on.
    //              Not from 115 on, which has IndexedDB in private tabs. With all cookies blocked every tab counts as normal.
    // Sources:     https://github.com/mozilla-firefox/firefox/blob/FENNEC_44_0b11_RELEASE/dom/indexedDB/ActorsParent.cpp#L19697-L19700
    //              https://github.com/mozilla-firefox/firefox/blob/FIREFOX_110_0_RELEASE/dom/indexedDB/ActorsParent.cpp#L15430-L15438
    try {
        if (typeof GLOBAL.indexedDB === 'undefined') return;

        // To delete a database that does not exist makes nothing; to open one would.
        const request: IDBOpenDBRequest = GLOBAL.indexedDB.deleteDatabase('web-launch-kit');

        request.onerror = function (event: Event): void {
            INCOGNITO = request.error !== null && request.error.name === 'InvalidStateError';
            // Else it reaches `window.onerror` of the page to 57.
            event.preventDefault();
        };
    } catch (_: unknown) {
    }
}
