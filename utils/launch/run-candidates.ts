import {getGlobal, GlobalLike} from "../common/get-global";
import {isWebURL, joining} from "../common/text";
import {isThenable} from "../common/type-guards";
import {AppOpenedBy, AppRun, LaunchAttempt, Launching, OpenURLBehaviour, URLStringOrFallback} from "../types";
import {createLaunchError} from "./errors";
import {INCOGNITO, isIncognitoPromptLost, readIncognito} from "./incognito";
import {isScriptURL, openURL} from "./open-url";
import {getDefaultTimeout} from "./timeouts";

const GLOBAL: GlobalLike = getGlobal();

const FUNCTION_FALLBACK_LABEL: string = '[function fallback]';

// The calls of `app()` that have not settled yet.
export const APP_RUNS: AppRun[] = [];

// The kit's click on its own link also reaches the page's click handlers. A launch that one of them makes is this one.
export let LAUNCHING: Launching | null = null;

function candidateBehaviour(by: AppOpenedBy, url: string): OpenURLBehaviour {
    // A store or fallback page is the outcome itself: no app switch to wait for.
    if ((by === 'fallback' || by === 'store') && isWebURL(url)) return {unverified: true};

    // Browser:     All browsers on iOS
    // Version:     iOS ≥ 9.0
    // Bug:         A universal link needs the main frame, another host and a gesture, live or the one that opened the page.
    // Rationale:   WebKit does not check whether a link or a script navigates: the anchor is a choice, not a proven need.
    // Sources:     https://github.com/WebKit/WebKit/blob/safari-601.1.46-branch/Source/WebKit2/UIProcess/WebPageProxy.cpp#L3337
    //              https://github.com/WebKit/WebKit/blob/safari-601.1.46-branch/Source/WebKit2/UIProcess/API/APINavigationAction.h#L68
    if (by === 'universal') return {anchor: true};

    return {};
}

function notifyAttempt(onAttempt: ((attempt: LaunchAttempt) => void) | undefined, attempt: LaunchAttempt): void {
    if (typeof onAttempt !== 'function') return;

    try {
        onAttempt(attempt);
    } catch (_: unknown) {
    }
}

function describeAttempts(attempted: LaunchAttempt[]): string {
    const routes: string[] = [];

    for (let i: number = 0; i < attempted.length; i++) routes.push(attempted[i].by);

    return ' ' + attempted.length + ' candidate(s) attempted (' + joining(routes, undefined, ' \u2b62 ') + '). Read error.attempted for the URLs.';
}

// Whether the click being handled right now was made by a script: by the kit on its own link, or by the page.
export function isScriptClick(event: Event | null | undefined): event is Event {
    // Browser:     Firefox; Chrome and Safari before `isTrusted`
    // Version:     Firefox < 66, Chrome < 46, Safari < 10
    // Bug:         `window.event` is missing, or does not tell whether a script made the click.
    // Rationale:   No click counts as a script's there, so a `fallback` that clicks a link can restart the launch. Versions by MDN.
    // Sources:     https://raw.githubusercontent.com/mdn/browser-compat-data/v8.1.14/api/Window.json
    //              https://raw.githubusercontent.com/mdn/browser-compat-data/v8.1.14/api/Event.json
    if (typeof event === 'undefined' || event === null) return false;

    return event.type === 'click' && event.isTrusted === false;
}

// Whether a launch that starts now may come from the kit's click on its link, or from a function `fallback` not yet ended.
export function isChained(): boolean {
    if (LAUNCHING !== null) return true;

    for (let i: number = 0; i < APP_RUNS.length; i++) {
        if (APP_RUNS[i].fallback) return true;
    }

    return false;
}

// Whether the page has cancelled the kit's click on its own link to open something else.
// What the page opens then cannot be taken over again, or the two would go on in turns.
export function isLinkTakenOver(): boolean {
    const event: Event | null | undefined = GLOBAL.event;

    return LAUNCHING !== null && (LAUNCHING.cancelled || (!LAUNCHING.chained && isScriptClick(event) && event.defaultPrevented));
}

// A call of the page that the kit's own click has set off gets that launch.
// If the page then cancels the click, as `return false` does in jQuery, the call is started after all.
export function joinLaunch(launching: Launching, call: () => Promise<AppOpenedBy>): Promise<AppOpenedBy> {
    const event: Event | null | undefined = GLOBAL.event;

    if (launching.chained || !isScriptClick(event)) return launching.promise;

    return new Promise<AppOpenedBy>(function (resolve: (result: Promise<AppOpenedBy>) => void): void {
        launching.joined.push(function (): void {
            launching.cancelled = event.defaultPrevented;

            resolve(launching.cancelled ? call() : launching.promise);
        });
    });
}

export function runCandidates(candidates: [AppOpenedBy, URLStringOrFallback][], timeout: number, onAttempt: ((attempt: LaunchAttempt) => void) | undefined, failure: string, detected?: 'api' | 'timeout', run?: AppRun): Promise<AppOpenedBy> {
    if (LAUNCHING !== null && !isLinkTakenOver()) {
        return joinLaunch(LAUNCHING, function (): Promise<AppOpenedBy> {
            return runCandidates(candidates, timeout, onAttempt, failure, detected, run);
        });
    }

    const chained: boolean = typeof run !== 'undefined' ? run.chained : isChained();
    let start: () => void = function (): void {
    };

    const promise: Promise<AppOpenedBy> = new Promise<AppOpenedBy>(function (resolve: (value: AppOpenedBy) => void, reject: (error: unknown) => void): void {
        const attempted: LaunchAttempt[] = [];
        const total: number = candidates.length;

        function step(index: number): void {
            if (index >= total) return reject(createLaunchError('all-failed', failure + describeAttempts(attempted), attempted));

            const by: AppOpenedBy = candidates[index][0];
            const url: URLStringOrFallback = candidates[index][1];
            const attempt: LaunchAttempt = typeof detected === 'undefined' ? {
                by: by,
                url: typeof url === 'string' ? url : FUNCTION_FALLBACK_LABEL,
                index: index,
                total: total,
            } : {
                by: by,
                url: typeof url === 'string' ? url : FUNCTION_FALLBACK_LABEL,
                index: index,
                total: total,
                detected: detected,
            };

            attempted.push(attempt);
            notifyAttempt(onAttempt, attempt);

            if (typeof url !== 'string') {
                if (typeof run !== 'undefined') {
                    run.fallback = true;
                    run.event = GLOBAL.event;
                }

                try {
                    const returned: unknown = url();

                    if (!isThenable(returned)) {
                        if (typeof run !== 'undefined') run.fallback = false;

                        return resolve(by);
                    }

                    return void returned.then(function (): void {
                        resolve(by);
                    }, function (): void {
                        if (typeof run !== 'undefined') run.fallback = false;

                        step(index + 1);
                    });
                } catch (_: unknown) {
                    if (typeof run !== 'undefined') run.fallback = false;

                    return step(index + 1);
                }
            }

            // Declining the incognito prompt opens the fallback in this URL, so in such a tab this candidate is the last.
            const prompted: boolean = by === 'intent' && /;S\.browser_fallback_url=https?(?::|%3a)/i.test(url) && !isScriptURL(url) && isIncognitoPromptLost();

            if (prompted) readIncognito();

            const outer: Launching | null = LAUNCHING;
            const launching: Launching = {promise: promise, run: run, chained: chained, joined: [], cancelled: false};
            let opened: Promise<void>;

            LAUNCHING = launching;

            try {
                opened = openURL(index, url, timeout, candidateBehaviour(by, url));
            } catch (error: unknown) {
                return reject(error);
            } finally {
                for (let i: number = 0; i < launching.joined.length; i++) launching.joined[i]();

                LAUNCHING = outer;
            }

            opened
                .then(function (): void {
                    resolve(by);
                })
                .catch(function (): void {
                    step(prompted && INCOGNITO ? total : index + 1);
                });
        }

        start = function (): void {
            step(0);
        };
    });

    // Started only here: `step` needs `promise` to hand it out.
    start();

    return promise;
}

// A `tel:`, `sms:` or `mailto:` URL as a one-candidate run, so a failure is a `LaunchError` as in `app()`.
export function openIntent(url: string, failure: string): Promise<void> {
    return runCandidates([['scheme', url]], getDefaultTimeout(), undefined, failure).then(function (): void {
    });
}
