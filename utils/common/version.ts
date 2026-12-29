import PlatformKit from "web-platform-kit";

export function isOlder(version: string, than: string): boolean {
    // Browser:     Any, such as an iPad app's web view or "Desktop site" on Android
    // Version:     Unknown (`''`)
    // Bug:         The user agent does not name the version asked for, such as that of the system.
    // Rationale:   The kit's own choice, not run on a device: an unknown version is taken for a current one.
    // Sources:     web-platform-kit 0.0.8, JSDoc of `os`
    return version !== '' && PlatformKit.compareVersion(version, than) < 0;
}

// Firefox for Android, of any version or from the one given on.
export function isFirefoxAndroid(since: string = ''): boolean {
    return PlatformKit.os.name === 'android' && PlatformKit.browser.name === 'firefox' && !isOlder(PlatformKit.browser.version, since);
}
