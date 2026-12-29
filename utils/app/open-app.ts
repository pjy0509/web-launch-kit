import PlatformKit from "web-platform-kit";
import {getGlobal, GlobalLike} from "../common/get-global";
import {createLaunchError} from "../launch/errors";
import {APP_RUNS, isChained, isLinkTakenOver, isScriptClick, joinLaunch, LAUNCHING, runCandidates} from "../launch/run-candidates";
import {AppOpenedBy, AppOpenOptions, AppRun, URLStringOrFallback} from "../types";
import {detectablePackage, detectInstalledApp, InstalledVerdict} from "./detect-installed";
import {ResolvedOptions, resolveOptions} from "./resolve-options";

const GLOBAL: GlobalLike = getGlobal();

export function app(options: AppOpenOptions = {}): Promise<AppOpenedBy> {
    // A link that the page takes over opens nothing, so the page's own call is a new one.
    const taken: boolean = isLinkTakenOver();

    if (LAUNCHING !== null && !taken) {
        return joinLaunch(LAUNCHING, function (): Promise<AppOpenedBy> {
            return app(options);
        });
    }

    // A call from a running function `fallback` starts anew: given its own promise, the `fallback` would wait for itself.
    // Not one from a link that the `fallback` clicks: a page that calls `app()` for every click would start over and over.
    const event: Event | null | undefined = GLOBAL.event;
    const scripted: boolean = isScriptClick(event);

    for (let i: number = 0; i < APP_RUNS.length; i++) {
        if (LAUNCHING !== null && LAUNCHING.run === APP_RUNS[i]) continue;
        if (!APP_RUNS[i].fallback || (scripted && APP_RUNS[i].event !== event)) return APP_RUNS[i].promise;
    }

    let resolved: ResolvedOptions;

    try {
        resolved = resolveOptions(options);
    } catch (error: unknown) {
        return Promise.reject(error);
    }

    const urls: [AppOpenedBy, URLStringOrFallback][] = resolved.candidates;
    const timeout: number = resolved.timeout;

    if (urls.length === 0) return Promise.reject(createLaunchError('no-candidates', 'No openable URL candidates were resolved for the current OS ("' + PlatformKit.os.name + '"). Provide at least one of: scheme, intent, universal, fallback, or store id for this platform.', []));

    const failure: string = 'Failed to open the application.';
    const detectable: string | null = detectablePackage(options, resolved.packageName);
    let settle: (result: Promise<AppOpenedBy>) => void = function (): void {
    };

    const run: AppRun = {
        promise: new Promise<AppOpenedBy>(function (resolve: (result: Promise<AppOpenedBy>) => void): void {
            settle = resolve;
        }),
        fallback: false,
        event: undefined,
        chained: isChained(),
    };

    function release(): void {
        for (let i: number = APP_RUNS.length - 1; i >= 0; i--) {
            if (APP_RUNS[i] === run) APP_RUNS.splice(i, 1);
        }
    }

    // Before the first candidate is fired, so that a handler of the page that the launch sets off gets this promise.
    APP_RUNS.push(run);

    run.promise.then(release, release);

    if (detectable === null) {
        settle(runCandidates(urls, timeout, options.onAttempt, failure, undefined, run));
    } else {
        settle(detectInstalledApp(detectable).then(function (verdict: InstalledVerdict): Promise<AppOpenedBy> {
            let shaped: [AppOpenedBy, URLStringOrFallback][] = urls;
            let detected: 'api' | 'timeout' = 'timeout';

            if (verdict === 'installed') {
                // The app is here: a store candidate can only misroute.
                const kept: [AppOpenedBy, URLStringOrFallback][] = [];

                for (let i: number = 0; i < urls.length; i++) {
                    if (urls[i][0] !== 'store') kept.push(urls[i]);
                }

                if (kept.length > 0) {
                    shaped = kept;
                    detected = 'api';
                }
            } else if (verdict === 'absent' && options.detectInstalled === 'strict') {
                // The app is taken to be missing: its scheme and intent could only run out their timeout.
                const kept: [AppOpenedBy, URLStringOrFallback][] = [];

                for (let i: number = 0; i < urls.length; i++) {
                    if (urls[i][0] !== 'scheme' && urls[i][0] !== 'intent') kept.push(urls[i]);
                }

                if (kept.length > 0) {
                    shaped = kept;
                    detected = 'api';
                }
            }

            return runCandidates(shaped, timeout, options.onAttempt, failure, detected, run);
        }));
    }

    return run.promise;
}
