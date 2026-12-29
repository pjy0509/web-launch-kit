import PlatformKit from "web-platform-kit";
import {DocumentLike, getGlobal, GlobalLike, NavigatorLike, RelatedApplicationLike} from "../common/get-global";
import {AppOpenOptions} from "../types";

const GLOBAL: GlobalLike = getGlobal();

const NAVIGATOR: NavigatorLike | undefined = GLOBAL.navigator;

// Browser:     Chrome (Android)
// Version:     v ≥ 80
// Bug:         The launch waits for `getInstalledRelatedApps()`, so a late answer would hold it back.
// Rationale:   The kit's choice. Chrome 133 on an emulator answered sooner after a tap, but not always while the page loaded.
// Sources:     https://developer.chrome.com/docs/capabilities/get-installed-related-apps
const DETECT_INSTALLED_DEADLINE: number = 200;

/** The package to ask about, or `null` where asking is pointless. Synchronous, so that such a page does not wait. */
export function detectablePackage(options: AppOpenOptions, packageName: string | undefined): string | null {
    if (options.detectInstalled === 'off') return null;

    // Browser:     All browsers on every system but Android
    // Version:     All versions
    // Bug:         `getInstalledRelatedApps()` never lists an Android app there, though Chrome on the desktop has it.
    // Rationale:   Android alone knows the platform `play`.
    // Sources:     https://developer.chrome.com/docs/capabilities/get-installed-related-apps
    //              https://github.com/chromium/chromium/blob/133.0.6943.49/components/installedapp/android/java/src/org/chromium/components/installedapp/InstalledAppProviderImpl.java#L52
    if (PlatformKit.os.name !== 'android') return null;
    if (typeof packageName === 'undefined') return null;
    if (typeof NAVIGATOR === 'undefined' || typeof NAVIGATOR.getInstalledRelatedApps !== 'function') return null;

    const doc: DocumentLike | undefined = GLOBAL.document;

    if (typeof doc === 'undefined' || typeof doc.querySelector !== 'function' || doc.querySelector('link[rel="manifest"]') === null) return null;

    return packageName;
}

export type InstalledVerdict = 'installed' | 'absent' | 'unknown';

export function detectInstalledApp(packageName: string): Promise<InstalledVerdict> {
    return new Promise<InstalledVerdict>(function (resolve: (verdict: InstalledVerdict) => void): void {
        let settled: boolean = false;

        function settle(verdict: InstalledVerdict): void {
            if (!settled) {
                settled = true;
                resolve(verdict);
            }
        }

        const timer: ReturnType<typeof setTimeout> = setTimeout(function (): void {
            settle('unknown');
        }, DETECT_INSTALLED_DEADLINE);

        try {
            if (typeof NAVIGATOR === 'undefined' || typeof NAVIGATOR.getInstalledRelatedApps !== 'function') {
                clearTimeout(timer);
                return settle('unknown');
            }

            NAVIGATOR.getInstalledRelatedApps().then(function (apps: RelatedApplicationLike[]): void {
                clearTimeout(timer);

                if (!apps || typeof apps.length !== 'number') return settle('unknown');

                for (let i: number = 0; i < apps.length; i++) {
                    if (apps[i] && apps[i].platform === 'play' && apps[i].id === packageName) return settle('installed');
                }

                // Browser:     Chrome (Android)
                // Version:     v ≥ 80
                // Bug:         The list is empty in an incognito tab, whether the app is installed or not.
                // Rationale:   By specification, run on 133. Also empty if app and page do not name each other: only `strict` trusts it.
                // Sources:     https://wicg.github.io/get-installed-related-apps/spec/#privacy-considerations
                //              https://github.com/chromium/chromium/blob/133.0.6943.49/components/installedapp/android/java/src/org/chromium/components/installedapp/InstalledAppProviderImpl.java#L207-L211
                settle('absent');
            }, function (): void {
                clearTimeout(timer);
                settle('unknown');
            });
        } catch (_: unknown) {
            clearTimeout(timer);
            settle('unknown');
        }
    });
}
