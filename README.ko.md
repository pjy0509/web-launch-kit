![npm](https://img.shields.io/npm/v/web-launch-kit)
![bundle size](https://img.shields.io/bundlephobia/minzip/web-launch-kit)
![types](https://img.shields.io/npm/types/web-launch-kit)

*[English](./README.md) · 한국어*

# web-launch-kit

IE 9 이상의 모든 브라우저에서 웹 페이지로 앱과 시스템 화면을 여는 TypeScript 라이브러리입니다.

- 설치된 앱을 커스텀 스킴, 안드로이드 `intent://`, iOS 유니버설 링크로 엽니다. 모두 열리지 않으면 폴백 페이지나 앱의 스토어 페이지를 엽니다.
- 전화 걸기, 문자·메일 작성, 지도, 파일·폴더 선택기, 시스템 설정 화면을 엽니다.
- 인앱 브라우저의 페이지를 외부 브라우저로 다시 엽니다.

```bash
npm install web-launch-kit
```

## API 한눈에 보기

| 멤버 | 타입 | 설명 |
| --- | --- | --- |
| `LaunchKit.version` | `string` | 설치된 패키지 버전 |
| `LaunchKit.debug` | `boolean` | 앱 전환 감지로 판정하는 시도 전마다 `debugger`에서 일시 중지(기본값 `false`) |
| `LaunchKit.SettingType` | `typeof SettingType` | 설정 화면 목록 · 이름 있는 내보내기로도 제공 |
| `LaunchKit.app(options?)` | `Promise<AppOpenedBy>` | 앱 열기 · 앱을 연 경로로 이행 |
| `LaunchKit.telephone(options?)` | `Promise<void>` | 전화 걸기 화면 열기(`tel:`) |
| `LaunchKit.message(options?)` | `Promise<void>` | 문자 작성 화면 열기(`sms:`) |
| `LaunchKit.mail(options?)` | `Promise<void>` | 메일 작성 화면 열기(`mailto:`) |
| `LaunchKit.map(options?)` | `Promise<AppOpenedBy>` | 검색어, 좌표, 경로로 지도 열기 |
| `LaunchKit.filepicker(options?)` | `Promise<File[]>` | 파일 또는 폴더 선택 |
| `LaunchKit.setting(type)` | `Promise<void>` | 시스템 설정 화면 열기 |
| `LaunchKit.escapeWebview(options?)` | `Promise<EscapeWebviewResult>` | URL(기본값: 현재 페이지)을 외부 브라우저로 다시 열기 |
| `LaunchKit.utils.canOpenIntent` | `boolean` | 현재 환경에서 `intent://`로 앱을 열 수 있는지 여부 |
| `LaunchKit.utils.canOpenUniversal` | `boolean` | 현재 환경에서 유니버설 링크로 앱을 열 수 있는지 여부 |
| `LaunchKit.utils.canOpenSetting(type)` | `boolean` | 현재 환경에서 `setting(type)`으로 해당 화면을 열 수 있는지 여부 |
| `LaunchKit.utils.canEscapeWebview` | `boolean` | 현재 환경에 `escapeWebview()` 경로가 있는지 여부 |
| `LaunchKit.utils.userActivation` | `UserActivationState` | 엔진이 보고하는 사용자 활성화 상태: `'active'`, `'sticky'`, `'none'`, `'unknown'` |
| `LaunchKit.utils.getTrackId(bundleId)` | `Promise<string \| undefined>` | 번들 ID의 App Store `trackId` |
| `LaunchKit.utils.getProductId(packageFamilyName, language?, country?)` | `Promise<string \| undefined>` | 패키지 패밀리 이름의 Microsoft Store `ProductId` |

`utils`의 getter는 접근할 때마다 다시 계산됩니다.

경로를 나타내는 `AppOpenedBy`는 `"scheme"`, `"universal"`, `"intent"`, `"fallback"`, `"store"` 중 하나입니다.

`app()`, `map()`, `telephone()`, `message()`, `mail()`, `escapeWebview()`는 `LaunchError`로 거부됩니다. `LaunchError`는 다음 필드가 있는 `Error`입니다.

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| `code` | `LaunchErrorCode` | 실패 원인 |
| `attempted` | `readonly LaunchAttempt[]` | 시도한 후보별 `{by, url, index, total, detected?}`(시도 순서) |

| `code` | 발생 메서드 | 조건 |
| --- | --- | --- |
| `unsupported-os` | `app()` | OS 감지 실패, Linux |
| `no-candidates` | `app()` | 현재 OS 블록 없음, 또는 블록에 후보 없음 |
| `all-failed` | `app()`, `map()`, `telephone()`, `message()`, `mail()` | 모든 후보 실패 |
| `not-in-webview` | `escapeWebview()` | 인앱 브라우저나 웹뷰가 아님 |
| `not-a-web-url` | `escapeWebview()` | http(s)가 아닌 URL |
| `no-escape-route` | `escapeWebview()` | 현재 환경에 경로 없음 |
| `escape-cooldown` | `escapeWebview()` | `cooldown` 안에 같은 URL로 탈출한 적이 있고, 호출 시점에 브라우저가 활성 상태의 사용자 제스처를 보고하지 않음 |
| `escape-failed` | `escapeWebview()` | 페이지가 떠나지 않음 |

`setting()`은 `Error`로 거부됩니다. `filepicker()`는 File System Access API의 오류로 거부되고, 사용자 제스처 없이 호출하면 `SecurityError`로 거부됩니다.

---

## 사용법

```js
// ESM
import LaunchKit from 'web-launch-kit'

// CommonJS
const { default: LaunchKit } = require('web-launch-kit')
```

```html
<!-- UMD -->
<script src="https://unpkg.com/web-launch-kit/dist/launch-kit.umd.min.js"></script>
<script>
    document.querySelector('#call').addEventListener('click', function () {
        window.LaunchKit.default.telephone({to: '+821012345678'})
    })
</script>
```

```ts
// TypeScript
import LaunchKit, {SettingType, type AppOpenOptions, type AppOpenedBy, type LaunchError} from 'web-launch-kit'

button.addEventListener('click', async () => {
  try {
    const openedBy: AppOpenedBy = await LaunchKit.app({
      ios: {universal: 'https://example.com/profile/42', bundleId: 'com.example.myapp', allowAppStore: true},
    } satisfies AppOpenOptions)
  } catch (error) {
    console.log((error as LaunchError).code)
  }
})
```

## 앱 실행

`app()`은 현재 OS의 블록만 사용합니다. 후보를 순서대로 시도하고, 처음 열린 후보의 경로로 이행됩니다.

```js
const openedBy = await LaunchKit.app({
  android: {
    scheme: 'myapp://profile/42',
    packageName: 'com.example.myapp',
    allowAppStore: true,
    allowWebStore: true,
    language: 'ko',                  // 스토어 페이지 언어
    country: 'KR',                   // 스토어 페이지 국가
  },
  ios: {
    universal: 'https://example.com/profile/42',
    scheme: 'myapp://profile/42',
    bundleId: 'com.example.myapp',   // trackId로 조회
    allowAppStore: true,
  },
})

console.log(openedBy) // "universal" | "scheme" | "intent" | "fallback" | "store"
```

### 후보

| OS | 순서 |
| --- | --- |
| 안드로이드 | `intent` → `scheme` → `fallback` → `market://` → Google Play 페이지 |
| iOS | `universal` → `scheme` → `fallback` → `itms-apps://` → App Store 페이지 |
| Windows | `scheme` → `fallback` → `ms-windows-store://` → Microsoft Store 페이지 |
| macOS | `scheme` → `fallback` → `macappstore://` → Mac App Store 페이지 |

- 후보는 지정했고 현재 환경에서 열 수 있을 때만 시도합니다(`canOpenIntent`, `canOpenUniversal`, [브라우저 지원](#브라우저-지원)의 인앱 브라우저).
- 안드로이드 Firefox는 `intent` 뒤의 일부 후보를 건너뜁니다([안드로이드 intent](#안드로이드-intent) 참고).
- 네이티브 스토어에는 `allowAppStore: true`, 스토어 페이지에는 `allowWebStore: true`가 필요합니다. 두 옵션의 기본값은 꺼짐입니다. 두 후보 모두 스토어 ID도 필요합니다: `packageName`(안드로이드), `trackId` 또는 `bundleId`(iOS, macOS), `productId` 또는 `packageFamilyName`(Windows).
- http(s) `fallback`은 페이지를 교체하고 바로 이행됩니다. 뒤의 스토어 후보는 실행되지 않습니다. 스토어까지 시도하려면 `fallback`을 지정하지 않거나 함수로 지정합니다.
- 함수 `fallback`은 호출되고, 반환한 Promise는 끝날 때까지 기다립니다. 정상적으로 끝나면 `'fallback'`으로 이행되고, 예외가 발생하거나 Promise가 거부되면 스토어 후보를 시도합니다.
- 함수 `fallback`이 반환한 Promise는 반드시 끝나야 합니다. 끝나지 않으면 `app()`도 끝나지 않고, 링크 클릭을 가로채 `app()`을 다시 호출하는 페이지에서는 그 뒤로 앱이 열리지 않을 수 있습니다.
- `javascript:`, `vbscript:`, `data:` URL은 열지 않습니다. 해당 후보는 실패로 처리하고 다음 후보를 시도합니다.
- 호출이 진행 중일 때 다시 호출하면 같은 Promise를 반환합니다. 단, 함수 `fallback`이 실행되는 동안의 호출은 새로 시작하므로 `fallback` 안에서 `app()`으로 다른 앱을 열 수 있습니다. `fallback`이 스크립트로 클릭한 링크의 클릭 핸들러에서 호출하면 진행 중인 Promise를 반환합니다. 단, Firefox 65 이하, Chrome 45 이하, Safari 9 이하에서는 새로 시작합니다.
- `<head>`의 스크립트처럼 `<body>`가 만들어지기 전에 호출하면 모든 URL을 `top.location.href`로 엽니다.

| 옵션 | OS | 설명 |
| --- | --- | --- |
| `scheme` | 전체 | 커스텀 스킴 URL(`myapp://path`) |
| `intent` | 안드로이드 | `intent://` URL |
| `universal` | iOS | 유니버설 링크 |
| `fallback` | 전체 | 앱 후보 다음에 시도할 URL 또는 함수 |
| `packageName` | 안드로이드 | 패키지 이름 |
| `bundleId` | iOS, macOS | 번들 ID · 스토어 허용 시 `trackId`로 조회 |
| `trackId` | iOS, macOS | App Store ID |
| `packageFamilyName` | Windows | 패키지 패밀리 이름 · 스토어 허용 시 `productId`로 조회 |
| `productId` | Windows | Microsoft Store ID |
| `allowAppStore` | 전체 | 네이티브 스토어 시도(기본값 `false`) |
| `allowWebStore` | 전체 | 스토어 페이지 시도(기본값 `false`) |
| `allowIntent` | 안드로이드 | `false`면 `intent://` 후보 제외(기본값 `true`) |
| `assumeAllowedInApp` | 안드로이드, iOS | `true`면 웨이보에서 스킴, 유니버설 링크, 네이티브 스토어 유지 · 웨이보 파트너 앱용 |
| `timeout` | 전체 | 후보별 대기 시간(ms) · 기본값 안드로이드 1000(Firefox 111 이상은 2000), iOS 2000, Windows·macOS 750 |
| `language` | 전체 | 스토어 페이지 언어 |
| `country` | 전체 | 스토어 페이지 국가(ISO 3166 alpha-2) |
| `storeParams` | 전체 | 모든 스토어 URL에 추가할 쿼리 파라미터 |

`onAttempt`와 `detectInstalled`는 OS 블록과 같은 단계에 지정합니다.

### 안드로이드 intent

- `intent`를 지정하면 비어 있는 `scheme`, `packageName`, `fallback`을 `intent`의 `scheme=`, `package=`, http(s) `S.browser_fallback_url`로 채웁니다.
- `intent` 없이 `scheme`을 지정하면 `scheme`으로 `intent`를 생성합니다.

  | `fallback` | 스토어 | `package=` | `S.browser_fallback_url` |
  | --- | --- | --- | --- |
  | http(s) URL | 무관 | `packageName` | `fallback` |
  | 없음 | 허용 | `packageName` | Google Play 페이지 |
  | 없음 | 허용 안 함 | 없음 | 없음 |
  | 함수, 기타 URL | 무관 | 없음 | 없음 |

- 앱이 없으면 브라우저가 첫 후보 안에서 `S.browser_fallback_url`을 직접 엽니다. 뒤의 후보는 실행되지 않습니다. `package=`만 있으면 Google Play를 엽니다. 웹뷰는 폴백을 직접 열지 않으므로 뒤의 후보도 실행합니다.
- `package=`가 없으면 같은 스킴을 처리하는 다른 앱이 열릴 수 있습니다. 스킴이 겹칠 수 있으면 `fallback`에 http(s) URL을 지정합니다. 그러면 인텐트는 `packageName`의 앱만 엽니다(Firefox 79 이상은 제외). `intent://`가 동작하지 않는 환경과 웹뷰에서는 `scheme`도 시도합니다.
- 안드로이드 Chrome 44–116의 시크릿 탭에서는 앱을 열기 전에 확인 창이 표시됩니다. intent에 http(s) `S.browser_fallback_url`이 있으면 다음 후보를 시도하지 않습니다. 다음 후보는 확인 창을 가리거나 닫습니다.
  - 확인 창에서 허용하면 앱이 열립니다. 취소하면 `S.browser_fallback_url`이 열립니다.
  - `app()`은 확인 창이 떠 있어도 `timeout`이 지나면 `all-failed`로 거부됩니다.
  - 스토어만 허용하면 앱이 없을 때 아무것도 열리지 않을 수 있습니다. 57–84와 92–116에서는 Google Play 앱이 없을 때이고, 57–84에서는 Google Play를 여는 확인 창을 취소했을 때도 해당합니다. http(s) `fallback`을 지정하면 앱이 없을 때 `fallback`이 바로 열립니다.
  - 상위 페이지와 출처가 다른 iframe에서는 111부터 이렇게 동작하며, 확인 창을 취소하면 아무것도 열리지 않습니다. 110까지는 다음 후보도 시도합니다.
- 안드로이드 Firefox는 다르게 동작합니다.
  - **`fallback`**: 79부터는 앱 주소의 intent에 http(s) `fallback`을 넣지 않습니다. 앱을 먼저 시도하고 이어서 `fallback`을 열므로, 같은 스킴을 처리하는 다른 앱이 열릴 수 있습니다. `scheme`이 웹 주소이면 intent에 그대로 넣습니다. 이때 134까지는 기본 설정에서 앱이 설치돼 있어도 `fallback`이 열립니다.
  - **Google Play**: 앱이 없으면 Firefox가 `package=`만으로 Google Play 앱을 직접 열며(133은 제외), `storeParams`는 전달되지 않습니다. 그래서 생성한 intent에는 43까지만 Google Play 페이지를 넣고, `storeParams`를 지정하면 68까지 넣습니다. 79부터는 `storeParams`를 지정하면 `package=`를 빼고 `market://`와 스토어 페이지로 전달합니다. `scheme`이 웹 주소이면 `package=`를 남기므로 전달되지 않을 수 있습니다.
  - **`allowAppStore`만 지정**하면 아무것도 열리지 않을 수 있습니다. 44부터는 앱과 Google Play 앱이 모두 없을 때, 82–116에서는 설치된 앱이 해당 주소를 처리하지 못할 때입니다. 이런 경우까지 처리하려면 `allowWebStore`도 지정합니다.
  - **44–110의 사생활 보호 탭**: 앱을 열기 전에 확인 창이 표시됩니다. 앱 주소에 이어 `market://`를 시도하면 확인 창의 대상이 앱에서 Google Play로 바뀝니다. 스토어 옵션에 따라 다음과 같이 시도합니다.
    - `allowWebStore`를 지정하면 `market://`를 시도하지 않습니다. 앱이 없으면 Google Play 앱 대신 Google Play 웹 페이지가 열릴 수 있습니다.
    - `allowAppStore`만 지정하면 intent의 `package=`로 Google Play를 엽니다. `storeParams`도 지정하면 68까지는 Google Play 웹 페이지가 열릴 수 있고, 79부터는 `storeParams`가 전달되지 않습니다.
    - `allowAppStore`만 지정했을 때 intent에 `package=`가 없거나 앱 `scheme`도 시도하는 경우에는 `market://`를 시도합니다. 이때는 앱이 설치돼 있어도 Google Play가 열릴 수 있습니다. 80, 81과 `allowIntent: false`가 여기에 해당합니다.
    - 쿠키를 모두 차단하면 사생활 보호 탭을 구분할 수 없습니다. 이때는 일반 탭과 같은 순서로 시도합니다.
    - 79–110에서 "앱에서 링크 열기"를 켜면 `allowWebStore`로 여는 Google Play 페이지도 확인 창의 대상을 Google Play로 바꿉니다.
  - **직접 지정한 `intent`**: 79부터는 http(s) `S.browser_fallback_url`이 있으면 그 폴백과 `package=`를 함께 뺍니다. `fallback`을 따로 지정하지 않았으면 그 페이지를 `fallback`으로 엽니다. 그 페이지가 해당 앱의 Google Play 페이지이면 `package=`는 남깁니다. 웹 주소는 그대로 둡니다.
  - **`intent`와 `scheme`을 함께 지정**: 둘이 같은 앱 주소이면 intent 다음에 `scheme`을 다시 시도하지 않습니다. 주소가 다르거나 `intent`에 별도의 `action`이 있으면, 59–68에서는 intent를 빼고 앱 `scheme`을 시도합니다. 79부터는 http(s) `S.browser_fallback_url`이 있는 웹 주소 intent도 앱 `scheme`이 있으면 뺍니다.
  - **데이터가 없는 `intent`**(`intent:#Intent;action=…;end`): 79부터는 앱이 열리지 않습니다. 60까지는 `package=`나 http(s) 폴백이 있을 때만 시도합니다. 열 앱이 없으면 Firefox가 비정상 종료되기 때문입니다.
- `allowIntent: false`면 후보를 `scheme`, `fallback`, 스토어 순으로 시도합니다. 직접 지정한 `intent`도 제외되지만, `intent`에서 파싱한 스킴·패키지·폴백은 사용합니다.

### 후보 판정

페이지가 숨겨지거나 포커스를 잃은 뒤 돌아오면, 또는 `pagehide`가 발생하면 후보가 열린 것으로 판정합니다. `timeout` 안에 둘 다 없으면 다음 후보를 시도합니다. 페이지가 떠난 뒤 돌아오기까지는 시간 제한이 없습니다.

- http(s) `fallback`과 스토어 페이지는 여는 즉시 이행됩니다.
- 웹 페이지를 연 유니버설 링크와 `S.browser_fallback_url`을 연 intent는 `pagehide`를 발생시키고, 각자의 경로로 이행됩니다.
- Safari는 앱을 열기 전에 확인창을 띄웁니다. 확인창이 떠 있는 동안에는 `timeout`이 흐르지 않습니다.
  - **macOS**(Safari 10+): 스킴을 숨긴 iframe으로만 엽니다. 확인창은 한 번만 뜨고, 앱이 없어도 페이지는 그대로입니다. 취소를 눌러도 열린 것으로 판정합니다. 페이지의 CSP가 iframe에서 이 스킴을 막으면 페이지에서 직접 여는데, 이때 14.1보다 높은 Safari(15.6부터 확인)에서는 확인창이 떠 있어도 `timeout`이 흐릅니다. `frame-src`에 스킴을 추가하면 이를 막을 수 있습니다.
  - **iOS**(12.2+): 사용자가 확인창에 답하면 `timeout`을 처음부터 다시 잽니다. "주소가 유효하지 않기 때문에 Safari가 해당 페이지를 열 수 없습니다." 알림도 마찬가지이므로, 앱이 없으면 사용자가 확인을 누른 뒤에 다음 후보를 시도합니다. 사용자가 열기를 누른 뒤 앱이 화면을 덮기까지 1.5초쯤 걸리므로 `timeout`은 이보다 길어야 합니다.

```mermaid
flowchart TD
    start(["app() 호출"]) --> pending{"진행 중인 app() 호출 있음?(함수 fallback 실행 중은 제외)"}
    pending -->|예| same["진행 중인 호출의 Promise 반환"]
    pending -->|아니요| os{"Android, iOS, Windows, macOS 중 하나?"}
    os -->|아니요| unsupported["거부: unsupported-os"]
    os -->|예| lookupQ{"스토어 허용, 스토어 ID 없음?"}
    lookupQ -->|예| lookup["GET 스토어 ID 조회(동기)"]
    lookupQ -->|아니요| build
    lookup --> build["현재 OS의 후보 생성"]
    build --> any{"후보 있음?"}
    any -->|아니요| none["거부: no-candidates"]
    any -->|예| detectQ{"detectInstalled 호출 가능?"}
    detectQ -->|예| ask["getInstalledRelatedApps(최대 200 ms)"]
    detectQ -->|아니요| next
    ask --> installed{"설치됨?"}
    installed -->|예| dropStore["스토어 후보 제외"]
    installed -->|아니요| strict{"빈 응답이고 'strict'?"}
    strict -->|예| dropApp["scheme·intent 제외"]
    strict -->|아니요| next
    dropStore --> next
    dropApp --> next
    next["onAttempt(attempt), 다음 후보"] --> fn{"함수 fallback?"}
    fn -->|예| invoke["함수 호출, Promise 대기"]
    invoke --> threw{"예외 발생 또는 거부?"}
    threw -->|아니요| resolved
    threw -->|예| more
    fn -->|아니요| cordova{"Cordova?"}
    cordova -->|예| system["cordova.InAppBrowser.open(url, '_system')"]
    cordova -->|아니요| universal{"유니버설 링크?"}
    universal -->|예| anchor["숨긴 링크 클릭"]
    universal -->|아니요| safari{"macOS의 Safari 10+이고 웹 주소가 아님?"}
    safari -->|예| only["URL을 연 숨긴 iframe(끝날 때 제거)"]
    safari -->|아니요| activation{"userActivation이 'active'·'sticky'이거나 첫 후보?"}
    only --> left
    activation -->|예| assign["top.location.href = url"]
    activation -->|아니요| anchor
    system --> web
    anchor --> web
    assign --> web{"http(s) fallback 또는 스토어 페이지?"}
    web -->|예| resolved
    web -->|아니요| plain{"Cordova, 웹 주소 또는 안드로이드의 Chromium·Firefox?"}
    plain -->|아니요| iframe["URL을 연 숨긴 iframe(500 ms 후 제거)"]
    plain -->|예| left
    iframe --> left{"timeout(Safari 확인창이 떠 있는 동안 정지) 안에 숨김, blur, pagehide 발생?"}
    left -->|아니요| more{"남은 후보 있음?"}
    left -->|예| hide{"pagehide?"}
    hide -->|예| resolved
    hide -->|아니요| back["focus 또는 visible까지 대기(시간 제한 없음)"]
    back --> resolved["경로로 이행"]
    more -->|예| next
    more -->|아니요| failed["거부: all-failed"]
    same --> finish
    unsupported --> finish
    none --> finish
    resolved --> finish
    failed --> finish
    finish(["종료"])

    classDef step stroke-dasharray: 5 4
    classDef request fill:#61affe1a,stroke:#61affe
    class build,ask,dropStore,dropApp,next,invoke,system,anchor,assign,only,iframe,back step
    class lookup request
```

### 스토어 ID

- 비어 있는 `trackId`나 `productId`는 스토어가 허용된 경우에만 `app()` 안에서 동기 요청으로 조회합니다. 조회를 건너뛰려면 페이지를 불러올 때 `utils.getTrackId` / `utils.getProductId`를 호출하거나 `trackId` / `productId`를 지정합니다.
- `utils.getTrackId`와 `utils.getProductId`는 같은 ID를 비동기로 조회합니다. 거부되지 않으며, 실패하면 `undefined`로 이행됩니다.
- 찾은 ID는 `localStorage`에 1시간 보관합니다. `localStorage`를 사용할 수 없으면 메모리에 보관합니다. 스토어에 앱이 없다는 결과는 메모리에 1시간, 실패한 요청은 30초 동안 보관합니다. 보관하는 동안 `app()`은 다시 조회하지 않습니다. `utils.*`는 실패한 요청을 바로 다시 조회합니다.
- `ProductId`는 마켓별로 보관합니다. `getProductId`에는 `app()`과 같은 `language` / `country`를 지정합니다.

| | trackId | ProductId |
| --- | --- | --- |
| 요청 | iTunes Lookup API(`itunes.apple.com/lookup`) | Microsoft display catalog(`displaycatalog.md.mp.microsoft.com`) |
| 마켓 | 없음 | `country`, 없으면 `language`(지정하지 않으면 감지한 언어)의 지역, 없으면 `US` |

### 스토어 URL

| OS | 네이티브 스토어 | 스토어 페이지 |
| --- | --- | --- |
| 안드로이드 | `market://details?id=<packageName>` | `https://play.google.com/store/apps/details?id=<packageName>&hl=<language>&gl=<COUNTRY>` |
| iOS | `itms-apps://itunes.apple.com/app/id<trackId>?mt=8` | `https://itunes.apple.com/<country>/app/id<trackId>?mt=8&l=<language>` |
| Windows | `ms-windows-store://pdp/?ProductId=<productId>` | `https://apps.microsoft.com/detail/<productId>?hl=<language>&gl=<COUNTRY>` |
| macOS | `macappstore://itunes.apple.com/app/id<trackId>?mt=12` | `https://apps.apple.com/<country>/app/id<trackId>?mt=12&l=<language>` |

- `language`와 `country`는 스토어 페이지에만 적용됩니다.
- 국가는 alpha-2 코드인 `country`이고, 없으면 `language`의 지역(`ko-KR` → `KR`)이나 추정 지역(`ko` → `KR`, web-locale-kit의 `maximize`)입니다. 둘 다 없으면 국가를 생략합니다. `KOR`, `419`는 사용하지 않습니다.
- `storeParams`는 네이티브 스토어 URL, 스토어 페이지, 생성한 intent 안의 Google Play 페이지에 URL 인코딩해 추가합니다.
- `storeParams`의 이름은 변환하지 않습니다. 스토어마다 이름이 다릅니다: Google Play `referrer`, App Store `ct`·`pt`, Microsoft Store `cid`.

```js
await LaunchKit.app({
  android: { scheme: 'myapp://', packageName: 'com.example.myapp', allowWebStore: true,
             storeParams: { referrer: 'mysrc=campaign-7' } },
  windows: { productId: '9NCB4Z0TZ6RR', allowAppStore: true,
             storeParams: { cid: 'campaign-7' } },
})
```

### 설치된 앱(안드로이드)

`detectInstalled`는 후보를 시도하기 전에 `navigator.getInstalledRelatedApps()`를 호출합니다. 안드로이드에서 다음 조건을 모두 충족할 때만 호출합니다.

- 엔진에 API가 있음
- 페이지에 `<link rel="manifest">`가 있음
- 패키지 이름을 지정함: `packageName` 또는 `intent`의 `package=`

200 ms보다 늦은 응답은 무시합니다. API는 페이지와 앱이 서로를 등록했을 때만 앱을 반환합니다.

- 페이지: 매니페스트의 `related_applications`에 앱을 등록합니다. Chrome은 앞의 세 항목만 확인합니다.
- 앱: `AndroidManifest.xml`의 `asset_statements`에 페이지 출처를 등록합니다. 사이트의 `assetlinks.json`은 확인하지 않습니다.

```json
{
  "related_applications": [{ "platform": "play", "id": "com.example.myapp" }]
}
```

```xml
<!-- AndroidManifest.xml의 <application> 안 -->
<meta-data android:name="asset_statements" android:resource="@string/asset_statements" />

<!-- res/values/strings.xml -->
<string name="asset_statements" translatable="false">
  [{ \"relation\": [\"delegate_permission/common.handle_all_urls\"], \"target\": { \"namespace\": \"web\", \"site\": \"https://example.com\" } }]
</string>
```

| 값 | 동작 |
| --- | --- |
| `'auto'`(기본값) | 설치됨 응답만 반영 · 설치된 앱이면 스토어 후보 제외, 빈 응답이면 변경 없음 |
| `'strict'` | 빈 응답을 미설치로 판정 · 스킴과 intent를 제외하고 다음 후보(폴백 또는 스토어)를 대기 없이 열기 |
| `'off'` | 호출하지 않음 |

- 다음 경우에는 앱이 설치되어 있어도 빈 응답을 반환합니다. `'strict'`는 이때도 폴백이나 스토어를 엽니다.
  - 시크릿 모드
  - 앱의 `asset_statements`에 페이지 출처가 없음
  - 매니페스트를 불러오지 못했거나 앱이 네 번째 이후 항목임
- `'strict'`는 페이지와 앱이 서로를 등록했을 때만 사용합니다.
- 후보가 하나도 남지 않게 되는 경우에는 아무것도 제외하지 않습니다.

### onAttempt

`onAttempt`는 각 후보를 시도하기 전에 동기로 호출됩니다. 대기 화면은 여기서 표시합니다. `onAttempt`에서 발생한 예외는 무시합니다.

```js
await LaunchKit.app({
  android: { scheme: 'myapp://profile/42', packageName: 'com.example.myapp', allowWebStore: true },
  onAttempt({ by, index, total }) {
    setStatus(by === 'store' ? 'Go to the store' : 'Opening the app… (' + (index + 1) + '/' + total + ')')
  },
})
```

시도별 `detected` 값:

| 값 | 조건 |
| --- | --- |
| `'api'` | `detectInstalled`가 확인한 결과를 적용함(제외할 후보가 없던 경우 포함) |
| `'timeout'` | `detectInstalled`로 확인했지만 적용한 결과 없음 |
| 없음 | `detectInstalled`를 호출하지 않음 |

## 통신 인텐트

```js
await LaunchKit.telephone({ to: '+82 10-1234-5678' })

await LaunchKit.message({ to: ['+821012345678', '+821087654321'], body: 'hello' })

await LaunchKit.mail({
  to: ['a@example.com', 'b@example.com'],
  cc: 'c@example.com',
  bcc: 'd@example.com',
  subject: 'Hi',
  body: 'from web-launch-kit',
})
```

| 메서드 | URL |
| --- | --- |
| `telephone` | `to`의 숫자, `+`, `*`, `#`(`%23`으로 변환), `,`(일시 정지)만 남긴 `tel:` · 내선 번호(`내선 12`, `ext. 12`, `x12`, `;ext=12`)는 `,12` |
| `message` | 각 `to`의 숫자, `+`, `-`, `.`만 남겨 `,`로 연결한 `sms:`(수신자가 여러 명이면 iOS 8 이상은 `sms:/open?addresses=`, macOS는 `sms://open?addresses=`) · `body`는 iOS 8 이상과 수신자가 여러 명인 macOS `&body=`, iOS 8 미만 `;body=`, 기타 `?body=` |
| `mail` | `to`, `cc`, `bcc`, `subject`, `body`를 RFC 6068로 인코딩한 `mailto:` · `body` 줄바꿈은 CRLF |

각 메서드는 페이지가 떠난 것으로 판정되면 이행됩니다. OS 기본 대기 시간 안에 떠나지 않으면 `all-failed`로 거부됩니다.

iPhone에서는 통화 확인창이 떠 있는 동안에도, 사용자가 취소를 눌렀을 때도 페이지에 이벤트가 전달되지 않습니다. 따라서 2초 안에 통화를 누르지 않으면 확인창이 떠 있어도 `telephone()`은 `all-failed`로 거부됩니다.

## 지도

```js
// 장소 검색
await LaunchKit.map({ query: 'Seoul City Hall' })

// 이름 붙은 핀이 있는 좌표
await LaunchKit.map({ coordinate: [37.5665, 126.9780], label: 'Seoul City Hall', zoom: 15 })

// 경로(origin 생략 시 현재 위치)
await LaunchKit.map({ directions: { destination: 'Seoul Station', origin: [37.5665, 126.9780] } })
```

`map()`은 OS의 지도 URL, 폴백 순으로 시도하고 `'scheme'` 또는 `'fallback'`으로 이행됩니다.

| OS | 지도 URL |
| --- | --- |
| iOS, macOS | `maps://` |
| 안드로이드 | `geo:`(경로는 없음) |
| Windows, Linux, 감지 실패 | 없음 |

- 폴백은 `fallback` 옵션(URL 또는 함수)이고, 없으면 Google Maps URL입니다.
- `directions`, `coordinate`, `query`를 함께 지정하면 `directions`, `coordinate` 순으로 우선합니다.
- `label`은 iOS와 macOS에서 `coordinate` 핀의 이름이 됩니다. 다른 OS에서는 `label`을 생략합니다.
- `zoom`은 OS의 지도 URL에 적용됩니다. Apple 지도에는 `coordinate`를 지정할 때만 적용되며, iOS에서는 `label`을 함께 지정하면 적용되지 않습니다. Google Maps URL에는 확대 수준이 없습니다.
- 안드로이드에서 경로는 폴백만 엽니다.
- Windows 지도 앱은 지원이 종료되었습니다. Windows에서는 폴백만 엽니다.
- `onAttempt`는 `app()`과 같이 동작합니다.

## 파일 선택기

```js
// 파일
const files = await LaunchKit.filepicker({ accept: ['image/*', '.pdf'], multiple: true })

// 폴더와 하위의 모든 파일
const tree = await LaunchKit.filepicker({ directory: true })
```

| 옵션 | 설명 |
| --- | --- |
| `accept` | MIME 타입과 확장자 · 배열 또는 쉼표로 구분한 문자열 |
| `multiple` | 여러 파일 선택 허용 |
| `directory` | 폴더 선택 · 하위의 모든 파일로 이행 |
| `id` | File System Access API 선택기 ID |
| `startIn` | 시작 폴더: `'desktop'`, `'documents'`, `'downloads'`, `'music'`, `'pictures'`, `'videos'` |

- `showOpenFilePicker` / `showDirectoryPicker`를 사용하고, 없으면 숨긴 `<input type="file">`(폴더는 `webkitdirectory`)을 사용합니다. `id`와 `startIn`은 File System Access API에만 적용됩니다.
- 교차 출처 프레임에서도 숨긴 입력란을 사용합니다. 파일 선택에서는 `accept`에 점을 포함해 16자보다 긴 확장자나 파라미터가 있는 MIME 타입 등 `showOpenFilePicker`가 거부하는 값이 있을 때도 사용합니다.
- `showDirectoryPicker`는 `accept`로 거르지 않습니다.
- 폴더의 파일에는 `webkitRelativePath`가 `<폴더>/<경로>` 형식으로 포함됩니다. 안드로이드 Firefox 141에서는 빈 문자열입니다.
- 취소하면 `[]`로 이행됩니다. 입력란의 `cancel` 이벤트가 없는 엔진에서는 다음과 같이 동작합니다.
  - 파일을 고르지 않고 페이지가 포커스를 되찾으면 1초 뒤 취소로 판정. Windows의 Chrome과 Edge는 선택 창이 열려 있는데도 포커스를 돌려줄 때가 있어, 그 뒤 페이지에서 처음으로 마우스를 움직이거나 클릭하거나 키를 누른 때부터 1초를 잼. 선택 창이 열려 있어도 페이지가 포커스를 유지할 수 있는 Windows의 Firefox 74 이하와 macOS의 Firefox 90 이하도 같으며, 호출하고 3초가 지난 뒤의 동작부터 판정. 선택 창이 열렸다는 신호가 없었다면 5초가 지난 뒤부터 판정. Esc로 닫으면 바로 판정. macOS에서 호출하고 3초가 지난 뒤 마우스로 닫으면 대개 커서를 움직이지 않아도 판정. Firefox 90 이하에서 느린 드라이브의 파일을 많이 고르는 등 파일이 이 1초보다 늦게 도착하면 파일을 받지 못함
  - 페이지를 클릭하면 취소로 판정
  - 1초 이상 지난 뒤의 클릭에서 `filepicker()`를 다시 호출하면 대기 중인 호출을 취소
- 여러 번 호출한 결과는 브라우저에 따라 다릅니다.
  - Firefox와 Safari, 숨긴 입력란을 사용하는 Chrome과 Edge(150 이상), Chrome 27 이하: 선택 창을 한 번에 하나만 엽니다. 클릭 한 번에 여러 번 호출하거나, 더블클릭처럼 1초 안에 다시 호출하거나, 선택 창이 열려 있는 동안 스크립트에서 호출하면 첫 호출의 창만 열립니다. 나머지 호출은 이 창이 닫힐 때 `[]`로 이행됩니다.
  - 숨긴 입력란을 사용하는 Chrome(28–149)과 Edge(149 이하): 클릭 한 번에 여러 번 호출하면 선택 창이 차례로 열리고, 호출마다 결과를 따로 받습니다. 사용자 제스처가 끝난 뒤 스크립트에서 호출하면 선택 창이 열려 있어도 `SecurityError`로 거부됩니다. Chrome 40 이하에서는 선택 창이 닫힐 때 `[]`로 이행됩니다.
- 사용자 제스처 없이 호출하면 선택 창이 열리지 않고 `SecurityError`로 거부됩니다. 호출 즉시 거부되지만, 다음 브라우저는 선택 창을 막았는지 알려 주지 않아 동작이 다릅니다.
  - Windows와 Linux의 Firefox 75–128: 페이지가 1초 동안 포커스를 잃지 않으면 거부
  - Windows와 Linux의 Firefox 67–74, macOS의 Firefox 67–128: 숨긴 `<iframe>`으로 확인하고 대개 1초 안에 거부
    - 거부한 뒤 10초 동안은 다시 확인할 수 없음 · 이 10초 동안의 호출은 Firefox 74 이상에서 즉시 거부
    - 이 10초 동안에도 67–73의 호출과, 74–84에서 클릭 후 5초 안에 한 호출, 폼 이벤트나 `pointerdown`에서 한 호출은 Firefox 66과 같음
    - 이 10초 동안에는 페이지가 사용자 제스처 없이 숨긴 `<iframe>`으로 여는 앱 링크도 막힘
    - 호출 전 10초 안에 페이지가 사용자 제스처 없이 숨긴 `<iframe>`으로 앱 링크를 열었을 때도(`app()` 포함) 확인할 수 없음 · 이때는 Firefox 66과 같으며, 74 이상에서는 클릭할 때도 거부
  - 데스크톱의 Firefox 66, Chrome 40 이하, Safari 9 이하: 페이지가 5초 동안 포커스를 잃지 않으면 거부 · Windows와 macOS의 Firefox 66에서는 5초가 지난 뒤 처음으로 마우스를 움직이거나 키를 누를 때 거부 · 거부되기 전에 페이지를 클릭하면 `[]`로 이행
  - 모바일의 Firefox 66–73, Chrome 40 이하, Safari 9 이하: 끝나지 않을 수 있음
  - Windows와 Linux의 Firefox 75–84에서 클릭 핸들러가 끝난 뒤 클릭 후 5초 안에 한 호출과 `change`, `submit` 등의 폼 이벤트나 `pointerdown`에서 한 호출: 페이지가 5초 동안 포커스를 잃지 않으면 거부
  - Chrome 41–45에서 스크립트로 만든 클릭에서 한 호출: Chrome 40 이하와 같음
  - Internet Explorer와 Edge 18 이하: 사용자 제스처가 있는지 확인하지 않으며, 제스처가 없다는 이유로 거부하지 않음
- 팝업을 허용한 사이트에서는 데스크톱의 Firefox 128 이하가 사용자 제스처 없이도 선택 창을 엽니다. 교차 출처 프레임에서는 Firefox 74–128이 즉시 거부합니다.
- 이 이벤트가 없는 엔진에서 다음 경우의 취소는 페이지를 다시 클릭할 때 알 수 있습니다.
  - 폴더 선택(데스크톱 Firefox 제외): 포커스가 돌아온 뒤 한참 지나 파일이 도착할 수 있음
  - macOS Safari에서 `accept`에 `image/jpeg`처럼 이미지 형식을 지정한 경우: Safari가 HEIC 사진을 변환한 뒤 전달함. `image/*`는 해당 없음
  - iOS에서 선택 메뉴나 파일 앱 시트를 닫은 경우: 페이지의 포커스가 바뀌지 않음

## 시스템 설정

```js
if (LaunchKit.utils.canOpenSetting(LaunchKit.SettingType.Network)) {
  await LaunchKit.setting(LaunchKit.SettingType.Network)
}
```

| `SettingType` | 안드로이드 `android.settings.` | Windows `ms-settings:` | macOS 13 이상 `x-apple.systempreferences:` | macOS 10.10–12 또는 10.15로 표시되는 macOS `x-apple.systempreferences:` |
| --- | --- | --- | --- | --- |
| `General` | `SETTINGS` | (콜론 뒤 없음) | `com.apple.systempreferences.GeneralSettings` | `com.apple.systempreferences.GeneralSettings` |
| `Network` | `WIFI_SETTINGS` | `network` | `com.apple.Network-Settings.extension` | `com.apple.preference.network`(10.10–12) |
| `Display` | `DISPLAY_SETTINGS` | `display` | `com.apple.Displays-Settings.extension` | `com.apple.preference.displays` |
| `Appearance` | `DISPLAY_SETTINGS` | `colors` | `com.apple.Appearance-Settings.extension` | `com.apple.preference.general` |
| `Accessibility` | `ACCESSIBILITY_SETTINGS` | `easeofaccess` | `com.apple.Accessibility-Settings.extension` | `com.apple.preference.universalaccess` |
| `Battery` | `BATTERY_SAVER_SETTINGS` | `powersleep` | `com.apple.Battery-Settings.extension` | `com.apple.preference.battery` · `com.apple.preference.energysaver`(10.10) |
| `Datetime` | `DATE_SETTINGS` | `dateandtime` | `com.apple.Date-Time-Settings.extension` | `com.apple.preference.datetime` |
| `Language` | `LOCALE_SETTINGS` | `regionlanguage` | `com.apple.Localization-Settings.extension` | `com.apple.Localization` |
| `Accounts` | `SYNC_SETTINGS` | `emailandaccounts` | `com.apple.Internet-Accounts-Settings.extension` | `com.apple.preferences.internetaccounts` |
| `Storage` | `INTERNAL_STORAGE_SETTINGS` | `storagesense` | `com.apple.settings.Storage` | `com.apple.settings.Storage` |

- 두 함수 모두 `type`이 필요하며, `canOpenSetting()`은 해당 화면을 열 수 있는지만 반환합니다. `type`이 없거나 `SettingType`에 없는 값이면 `canOpenSetting()`은 `false`를 반환하고 `setting()`은 거부됩니다.
- 0.0.15까지 `canOpenSetting`은 괄호 없이 읽는 값이었고, `type` 없는 `setting()`은 `General`을 열었습니다. JavaScript에서 괄호 없이 쓴 `if (LaunchKit.utils.canOpenSetting)`은 이제 항상 참입니다.
- 브라우저에서 설정을 열 수 있는 버전은 Android 14부터이며, Pixel은 Android 13의 2023년 3월 빌드부터입니다. `canOpenSetting()`은 Android 13 미만에서 `false`이고, 13에서는 Pixel 4와 4 XL을 뺀 Pixel에서만 `true`입니다. 2023년 3월 이전 Android 13 빌드의 Pixel은 `true`여도 열리지 않습니다. Firefox에서는 모델명을 확인할 수 없으며, 13에서 `false`입니다.
- 안드로이드 Firefox에서는 61–68에서만 설정 화면을 열 수 있습니다.
- 안드로이드의 Facebook 593, Messenger 560(사용자 에이전트에 Facebook으로 표시되면 593), Instagram 461, Threads 434, Baidu 15.90 미만과 WeChat, QQ, Qzone, Weibo, TikTok에서는 `canOpenSetting()`이 `false`입니다.
- Facebook, Messenger, Instagram, Threads, UC Browser, QQ Browser에서는 설정을 열기 전에 확인 창이 표시됩니다. `setting()`은 확인 창이 떠 있는 동안 이행되며, 취소해도 결과는 같습니다.
- Chrome 110 이상과 이를 기반으로 한 대부분의 브라우저에서는 안드로이드 버전과 모델명이 페이지가 열린 직후에 확인됩니다. http 페이지에서는 확인할 수 없고, "데스크톱 사이트" 모드에서는 Chrome 148, Samsung Internet 31부터 확인됩니다. 확인되기 전에는 Android 13 미만에서도 모든 화면에 대해 `canOpenSetting()`이 `true`입니다.
- `canOpenSetting()`은 페이지를 불러올 때가 아니라 사용자가 탭할 때 호출해야 합니다. Windows와 macOS에서는 첫 호출에 최대 0.4초가 걸릴 수 있습니다.
- `setting()`은 URL 하나를 열고 750 ms를 기다립니다. 같은 `type`에 대해 `canOpenSetting()`이 `false`이거나 URL이 열리지 않으면 `Error`로 거부됩니다.
- OnePlus, Oppo, Realme(Android 14 이상)의 `Storage`는 저장 공간 화면, "About device" 순으로 시도합니다. UC Browser에서는 저장 공간 화면만 시도합니다. Chromium 125 이상을 기반으로 한 브라우저(인앱 브라우저 제외)에서는 두 번째 화면을 열기 전에 "Continue to Settings?" 확인 창이 표시됩니다. `setting()`은 확인 창이 떠 있는 동안 이행되며, 취소해도 결과는 같습니다.
- `General`은 Windows와 macOS 10.10–12에서 설정의 첫 화면을, macOS 13 이상에서 "일반" 화면을 엽니다.
- macOS 11과 12의 `Battery`는 배터리가 있는 Mac에서만 열립니다. 배터리가 없는 Mac에서는 설정의 첫 화면이 열립니다.

오래된 시스템에서는 URL로 열 수 없는 화면이 있습니다.

| 시스템 | `canOpenSetting(type)`이 `false`인 화면 |
| --- | --- |
| Windows 10 | `Accessibility`, 1507 버전은 `Network` 포함 |
| macOS 10.10 | `Appearance`, `Storage` |
| macOS 10.11–10.15 | `General`, `Accessibility`를 뺀 모든 화면 |
| macOS 11 | `General`, `Accessibility`, `Battery`를 뺀 모든 화면 |
| macOS 12 | `General`, `Accessibility`, `Battery`, `Language`를 뺀 모든 화면 |

Safari와 Firefox, http 페이지의 Chromium 브라우저는 Windows 11을 10으로, macOS 10.15 이상을 모두 10.15로 표시합니다. 이때는 시스템 글꼴로 버전을 구분합니다. 구분할 수 없으면 `canOpenSetting()`은 `true`입니다. 1507 버전은 Edge 12와 https 페이지의 Chromium 95 이상에서만 확인됩니다.

일부 제조사는 특정 화면을 브라우저에서 열 수 없게 막아 두었습니다. 기기는 모델명(`CPH…`, `LE2…`, `RMX…`, `V2…`, `2…`, `M2…`, `ELI-NX9` 등)으로 구분합니다.

| 기기 | 화면 | `canOpenSetting(type)` | `setting(type)` |
| --- | --- | --- | --- |
| Honor(Android 14–16) | 모든 화면 | `false` | 거부 |
| Oppo, Realme(Android 14–17), OnePlus(14–16) | `General` | `false` | 거부 |
| Vivo(Android 14, 15) | `General` | `false` | 거부 |
| Vivo(Android 16) | `Storage`, `Language` | `false` | 거부 |
| Xiaomi, Redmi, POCO(Android 14–17) | `Accounts` | `false` | 거부 |
| OnePlus, Oppo, Realme(Android 14 이상) | `Storage` | `true` | 저장 공간 화면, "About device" 순으로 시도 |
| Oppo, Realme(Android 14) | `Battery` | `true` | "Battery optimization" 열기 |

Vivo(Android 16)와 Xiaomi(Android 14–17)에서는 `General`이 열리며, 막힌 화면은 그 안에서 들어갈 수 있습니다. KakaoTalk과 UC Browser에서는 표의 막힌 화면도 `canOpenSetting()`이 `true`이며, Vivo(Android 16)에서만 `false`입니다.

Firefox 61–68, Chrome 148과 Samsung Internet 31 미만의 "데스크톱 사이트" 모드, http 페이지의 Chrome 110 이상에서는 모델명을 확인할 수 없고, 같은 제조사라도 일부 기기는 모델명 형식이 다릅니다. 이때는 막힌 화면도 `canOpenSetting()`이 `true`이며, `setting()`은 거부됩니다. 단, Oppo, Realme(Android 14)의 `Battery`와 Vivo(Android 16)의 `Language`는 열린 뒤 바로 닫히며, `setting()`은 이행됩니다.

## 인앱 브라우저 탈출

```js
if (LaunchKit.utils.canEscapeWebview) {
  await LaunchKit.escapeWebview()
}

// 현재 페이지 대신 다른 URL
await LaunchKit.escapeWebview({ url: 'https://example.com/checkout' })
```

`escapeWebview()`는 URL을 외부 브라우저로 다시 엽니다. `{route, url, verified}`로 이행됩니다.

| `route` | 환경 | 여는 URL | `verified` |
| --- | --- | --- | --- |
| `kakaotalk` | 카카오톡(안드로이드, iOS) | `kakaotalk://web/openExternal?url=<URL>` | `true` |
| `line` | LINE(안드로이드, iOS) | `openExternalBrowser=1`을 추가한 URL | `false` |
| `weibo` | 웨이보(안드로이드) | `sinainternalbrowser=external`을 추가한 URL | `false` |
| `intent` | 기타 안드로이드 웹뷰(WeChat, QQ, Qzone, Baidu 제외) | Chrome용 `intent://`(`package=com.android.chrome`) | `true`, Facebook, Messenger, Instagram, Threads에서는 `false` |
| `x-safari` | iOS 17.3 이상의 기타 iOS 웹뷰(Facebook, Messenger, Instagram, Threads, WeChat, Weibo 제외), `https:` URL만 | `x-safari-<URL>` | `true` |

- `verified: false`는 탈출을 실행했지만 결과를 확인할 수 없다는 뜻입니다. LINE과 웨이보 경로는 같은 페이지에서 URL을 엽니다. 안드로이드 Facebook, Messenger, Instagram, Threads는 Chrome을 열기 전에 확인 창을 표시하며, 취소해도 이행됩니다.
- `x-safari-`는 문서화되지 않은 스킴입니다. 기본 브라우저와 관계없이 항상 Safari를 엽니다. iOS 17.3부터 `https:` URL에만 동작합니다.
- `intent://`에는 `S.browser_fallback_url`이 없습니다. 열 수 없어 페이지에 머무르면 `escape-failed`로 거부됩니다. `escape-failed`면 현재 페이지에서 앱을 엽니다.
- 안드로이드 TikTok은 채팅과 검색 결과의 링크에서 Chrome을 엽니다. 프로필과 스토리의 링크에서는 아무것도 열리지 않고 `escape-failed`로 거부됩니다.
- 안드로이드 UC Browser와 QQ Browser는 Chrome을 열기 전에 확인 창을 표시합니다. 1초 안에 Chrome이 열리지 않으면 `escape-failed`로 거부됩니다.
- LINE의 LIFF 페이지와 안드로이드 LINE의 출처가 다른 iframe에서는 외부 브라우저가 열리지 않습니다. 이때도 `verified: false`로 이행됩니다.
- http(s) URL만 다시 엽니다. 웹뷰 밖에서는 거부됩니다. 버튼은 `utils.canEscapeWebview`가 `true`일 때만 표시합니다.
- 카카오톡과 LINE을 제외하고, 다음 환경의 웹뷰에서도 거부됩니다. 카카오톡과 LINE은 데스크톱에서도 거부되지 않지만, 외부 브라우저가 열리는지는 확인되지 않았습니다.
  - 안드로이드 WeChat, QQ, Qzone, Baidu
  - 안드로이드 Facebook, Messenger 507 미만, Instagram 355 미만, Threads 381 미만
  - 안드로이드 웨이보에서 출처가 다른 iframe
  - iOS 17.3 미만, iOS의 `http:` URL
  - iOS의 Facebook, Messenger, Instagram, Threads, WeChat, Weibo
  - 데스크톱

같은 탭에 다시 열린 페이지는 불러오는 즉시 다시 탈출하며 끝없이 반복될 수 있습니다. `cooldown`은 반복된 탈출을 거부합니다.

```js
await LaunchKit.escapeWebview({ cooldown: 5000 })  // ms, 기본값 3000, 0이면 끔
```

`escape-cooldown`은 다음 조건을 모두 충족할 때만 발생합니다.

- 같은 탭이 `cooldown` ms 안에 같은 URL로 탈출함
- `navigator.userActivation.isActive`가 `false`이거나, 엔진에 `navigator.userActivation`이 없고 경로가 `line` 또는 `weibo`임

사용자가 버튼을 다시 누르면 통과합니다. `navigator.userActivation`이 없는 엔진은 `line`과 `weibo` 경로에서만 거부하며, `cooldown` 안에 다시 누른 경우도 거부합니다.

## 콘솔에서 테스트하기

DevTools 콘솔에서 호출하면 포커스가 없어 앱 전환 감지가 동작하지 않습니다. `debug`를 켜면 이동 전에 `debugger`에서 일시 중지합니다. 재개를 누르면 포커스가 돌아옵니다. Chrome은 기본 설정에서 콘솔 명령을 사용자 동작으로 처리합니다. 그렇지 않은 브라우저에서는 사용자 활성화도 없습니다.

```js
LaunchKit.debug = true

await LaunchKit.app({ ios: { scheme: 'myapp://profile/42' } })
```

`filepicker()`를 제외한 모든 메서드에서, 앱 전환 감지로 판정하는 시도마다 한 번 일시 중지합니다. http(s) 폴백, 스토어 페이지, `verified: false`인 탈출은 일시 중지 없이 열립니다. 테스트할 때만 켭니다.

---

## 참고

- 메서드는 클릭이나 탭 핸들러(사용자 제스처) 안에서 호출합니다. 핸들러 밖에서도 `app()`은 모든 후보를 시도하지만, `filepicker()`는 선택 창을 열지 못합니다.
- 이행된 경로는 페이지가 떠난 것으로 판정되었다는 뜻입니다. 앱이 열렸다는 보장은 아닙니다.
- 현재 페이지와 같은 도메인의 유니버설 링크는 앱이 아닌 브라우저에서 열립니다.
- 안드로이드의 데스크톱 사이트(Chrome 148, Samsung Internet 31, Firefox 33 이상)에서는 라이브러리를 불러올 때 `blob:` URL로 `SharedWorker`를 시작합니다. CSP가 있는 페이지에는 `worker-src blob:`이 필요합니다. 없으면 브라우저가 위반을 기록하고 안드로이드 버전과 모델명을 확인할 수 없지만, 모든 메서드는 정상 동작합니다.

## 브라우저 지원

**IE 9**까지 동작합니다. 모든 메서드가 `Promise`를 반환합니다. IE 9–11에는 `Promise` 폴리필이 필요합니다.

| 환경 | 동작 |
| --- | --- |
| OS 감지 실패, Linux(ChromeOS, Tizen, webOS 등) | `app()`은 `unsupported-os`로 거부 · `map()`은 폴백만 시도 · `setting()`은 거부 · `tel:`, `sms:`, `mailto:`는 열림 |
| iOS 9 미만 | 유니버설 링크 없음 |
| iOS | 설정 화면 없음 |
| 안드로이드 Firefox 41 미만, 80, 81 · Opera 14 미만 | `intent://` 없음 |
| 안드로이드 Firefox | 앱을 열기 전에 확인 창 표시(44부터 사생활 보호 탭, 111부터는 "앱에서 링크 열기"가 "항상"이 아니면 모든 탭) · 페이지는 확인 창이 떴는지 알 수 없어 `timeout`이 지나면 확인 창 뒤에서 폴백이나 Play 페이지가 열리며, 설치된 앱은 확인 창에서 계속 열 수 있음 · `app()`은 그 전에 끝나며, 폴백과 Play 페이지가 모두 없으면 `all-failed`로 거부됨 · 설정 화면은 61–68만 |
| 안드로이드 WeChat, QQ, Qzone, Baidu | `intent://`, 스킴, `market://` 없음 |
| 안드로이드 Facebook, Messenger, Instagram, TikTok, `ultralite app_version/`이 포함된 사용자 에이전트 | `escapeWebview()` 외에는 `intent://` 없음 |
| iOS WeChat | 스킴, `itms-apps://` 없음 · 유니버설 링크는 WeChat 7.0.5부터 |
| iOS QQ, QQBrowser, UC Browser, Qzone | 유니버설 링크 없음 |
| 웨이보 | `intent://` 없음 · `assumeAllowedInApp: true` 없이는 스킴, 유니버설 링크, 네이티브 스토어 없음 |
| Windows 10 미만, macOS 10.10 미만 | 설정 화면 없음 |
| Android 13 미만, Pixel이 아니거나 Pixel 4, 4 XL인 Android 13 | 설정 화면 없음 |

| 기능 | 지원 버전 | 없을 때 |
| --- | --- | --- |
| `Promise` | Chrome 32+, Edge 12+, Firefox 29+, Safari 8+ · IE 없음 | 폴리필 필요 |
| `fetch` | Chrome 42+, Edge 14+, Firefox 39+, Safari 10.1+ · IE 없음 | `utils.getTrackId` / `getProductId`는 `XMLHttpRequest` 사용 |
| 교차 출처 `XMLHttpRequest` | IE 10+, Chrome 4+, Firefox 3.5+, Safari 4+ | `utils.getTrackId` / `getProductId`는 https 페이지에서만 `XDomainRequest` 사용 · `app()`은 ID를 조회하지 않음: `trackId` / `productId`를 지정하거나 `utils.*`를 먼저 호출 |
| `navigator.userActivation` | Chrome 72+, Firefox 120+, Safari 16.4+ | `userActivation`은 `'unknown'` · 탈출 쿨다운은 `line`과 `weibo` 경로에서만 거부 |
| `navigator.getInstalledRelatedApps` | Chrome for Android 80+ | `detectInstalled`는 호출하지 않음 |
| `showOpenFilePicker` / `showDirectoryPicker` | Chrome·Edge 86+, Chrome for Android 132+ · Firefox, Safari 없음 | 숨긴 `<input type="file">` |
| 입력란의 `cancel` 이벤트 | Chrome 113+, Firefox 91+, Safari 16.4+ | 페이지가 포커스를 되찾고 1초 뒤(Windows의 Chrome·Edge와 Firefox 74 이하, macOS의 Firefox 90 이하는 첫 마우스 이동·클릭·키 입력부터 1초 · macOS에서는 마우스로 닫은 때부터 1초일 수도 있음), 또는 다음 클릭 때 취소로 이행 |
| `Intl.Locale` | Chrome 74+, Firefox 75+, Safari 14+ · IE 없음 | 추정 지역은 web-locale-kit 내장 표에서 조회 |

버전은 MDN browser-compat-data 기준입니다.
