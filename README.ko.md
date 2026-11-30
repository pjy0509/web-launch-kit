![npm](https://img.shields.io/npm/v/web-launch-kit)
![bundle size](https://img.shields.io/bundlephobia/minzip/web-launch-kit)
![types](https://img.shields.io/npm/types/web-launch-kit)

*[English](./README.md) · 한국어*

# web-launch-kit

웹에서 **외부 앱**과 **통신 인텐트**를 실행하는 TypeScript 라이브러리. 딥링크·커스텀 스킴,
안드로이드 `intent://`, iOS 유니버설 링크, 앱스토어·웹스토어 폴백을 다루며 후보를 순서대로
시도해 하나가 성공할 때까지 진행합니다. `tel`, `sms`, `mailto`, 파일 선택기, 시스템 설정
딥링크도 포함합니다.

```bash
npm install web-launch-kit
```

번들은 자체 완결형이라(OS·로케일 감지가 인라인됨) 다른 스크립트가 필요 없습니다.

## API 한눈에 보기

`LaunchKit`은 싱글톤입니다.

| 멤버 | 시그니처 | 설명 |
| --- | --- | --- |
| `LaunchKit.version` | `string` | 설치된 패키지 버전 |
| `LaunchKit.debug` | `boolean` (get/set) | 각 실행 시도 전에 `debugger`로 정지. 기본값 `false` |
| `LaunchKit.SettingType` | `enum` | 설정 화면: `General`, `Network`, `Display`, `Appearance`, `Accessibility`, `Battery`, `Datetime`, `Language`, `Accounts`, `Storage` |
| `LaunchKit.app(options?)` | `Promise<AppOpenedBy>` | 가능한 최선의 경로로 앱을 실행하고, 어떤 경로로 열렸는지 반환 |
| `LaunchKit.telephone(options?)` | `Promise<void>` | 전화 앱 열기 (`tel:`) |
| `LaunchKit.message(options?)` | `Promise<void>` | 문자 작성 열기 (`sms:`) |
| `LaunchKit.mail(options?)` | `Promise<void>` | 메일 작성 열기 (`mailto:`) |
| `LaunchKit.map(options?)` | `Promise<AppOpenedBy>` | 검색어·좌표·경로로 지도 열기. OS별 네이티브 앱과 Google Maps 웹 폴백 |
| `LaunchKit.filepicker(options?)` | `Promise<File[]>` | 파일 또는 디렉터리 선택 (File System Access API, input 폴백) |
| `LaunchKit.setting(type?)` | `Promise<void>` | 지원되는 환경에서 시스템 설정 화면 열기 |
| `LaunchKit.escapeWebview(options?)` | `Promise<void>` | URL(기본값은 현재 페이지)을 외부 브라우저에서 다시 열어 인앱 웹뷰에서 탈출 |
| `LaunchKit.utils` | object | `canOpenIntent` / `canOpenUniversal` / `canOpenSetting` / `canEscapeWebview` getter와 비동기 `getTrackId(bundleId)` / `getProductId(packageFamilyName, language?, country?)` |

`AppOpenedBy`는 `"scheme"`, `"universal"`, `"intent"`, `"fallback"`, `"store"` 중 하나입니다.

`app()`과 `map()`은 `LaunchError`로 reject합니다 — 필드 두 개가 붙은 실제 `Error`입니다.

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| `code` | `"unsupported-os" \| "no-candidates" \| "all-failed"` | 실패 사유 |
| `attempted` | `readonly LaunchAttempt[]` | 시도한 모든 후보의 `{ by, url, index, total }` |

---

## ESM

```js
import LaunchKit from 'web-launch-kit'

await LaunchKit.telephone({ to: '+821012345678' })
```

## CommonJS

번들이 `exports: "named"`로 빌드되어 싱글톤은 `.default` 아래에 있습니다.

```js
const { default: LaunchKit } = require('web-launch-kit')

LaunchKit.telephone({ to: '+821012345678' })
```

## UMD (브라우저 `<script>`)

전역 `LaunchKit`은 네임스페이스 객체이고 싱글톤은 `LaunchKit.default`입니다.
`SettingType`은 `LaunchKit.SettingType`으로도 접근할 수 있습니다.

```html
<script src="https://unpkg.com/web-launch-kit/dist/launch-kit.umd.min.js"></script>
<script>
    document.querySelector('#call').addEventListener('click', function () {
        window.LaunchKit.default.telephone({to: '+821012345678'})
    })
</script>
```

## TypeScript

싱글톤의 형태는 `LaunchKitInstance`로 export되고, 모든 옵션 객체에 이름이 붙어 있습니다 —
`AppOpenOptions`, `AndroidAppInfo`, `IOSAppInfo`, `WindowsAppInfo`, `MacOSAppInfo`,
`TelephoneOptions`, `MessageOptions`, `MailOptions`, `MapOptions`, `FilepickerOptions`,
`EscapeWebviewOptions`. `SettingType`은 값 export이고 `AppOpenedBy`는 타입입니다.

```ts
import LaunchKit, {
  SettingType,
  type AppOpenOptions,
  type AppOpenedBy,
} from 'web-launch-kit'

const options: AppOpenOptions = {
  ios: { universal: 'https://example.com/profile/42', bundleId: 'com.example.myapp' },
}

const openedBy: AppOpenedBy = await LaunchKit.app(options)

if (LaunchKit.utils.canOpenSetting) await LaunchKit.setting(SettingType.Network)
```

## 앱 실행

`app()`은 플랫폼별 옵션을 받고 현재 OS에 해당하는 블록만 사용합니다. 후보 목록을 순서대로
만들어 하나가 앱을 실행할 때까지 시도하고, 성공한 경로를 반환합니다.

```mermaid
flowchart TD
    A([LaunchKit.app called]) --> B{Detect OS via PlatformKit}
    B -->|unknown| E1([Reject: unsupported OS])
    B -->|android| AND
    B -->|ios| IOS
    B -->|windows| WIN
    B -->|macos| MAC

    subgraph AND["android · resolveOptions"]
        A1{"intent given, but scheme /<br/>packageName / fallback missing?"}
        A1 -->|yes| A2["parseIntentURL:<br/>derive scheme · packageName · fallback"]
        A1 -->|no| A3
        A2 --> A3{"allowIntent, and scheme given<br/>but intent missing?"}
        A3 -->|yes| A4["createIntentURL:<br/>scheme + packageName + fallback"]
        A3 -->|no| A5
        A4 --> A5["Priority list:<br/>intent (if allowIntent and canOpenIntent) ⭢ scheme (if canOpenScheme)<br/>⭢ fallback ⭢ app store (if canOpenScheme) ⭢ web store"]
    end

    subgraph IOS["ios · resolveOptions"]
        I1{"bundleId given, but trackId missing?"}
        I1 -->|yes| I2["getTrackId:<br/>iTunes lookup API (bundleId ⭢ trackId)"]
        I1 -->|no| I3
        I2 --> I3["Priority list:<br/>universal (if canOpenUniversal) ⭢ scheme (if canOpenScheme)<br/>⭢ fallback ⭢ app store (if canOpenScheme) ⭢ web store"]
    end

    subgraph WIN["windows · resolveOptions"]
        W1{"packageFamilyName given,<br/>but productId missing?"}
        W1 -->|yes| W2["getProductId:<br/>packageFamilyName ⭢ productId"]
        W1 -->|no| W3
        W2 --> W3["Priority list:<br/>scheme ⭢ fallback<br/>⭢ app store ⭢ web store (by productId)"]
    end

    subgraph MAC["macos · resolveOptions"]
        M1{"bundleId given, but trackId missing?"}
        M1 -->|yes| M2["getTrackId:<br/>iTunes lookup API (bundleId ⭢ trackId)"]
        M1 -->|no| M3
        M2 --> M3["Priority list:<br/>scheme ⭢ fallback<br/>⭢ app store ⭢ web store (by trackId)"]
    end

    subgraph LOC["web store · createWebStoreURL"]
        L1{"country given?"}
        L1 -->|yes| L3["Play · MS Store: hl / gl parameters<br/>App Store: /country/ path + l parameter"]
        L1 -->|no| L2["Derive from language:<br/>region subtag ⭢ Intl.Locale.maximize()<br/>⭢ omit (store geolocation)"]
        L2 --> L3
    end

    A5 -.->|"web store"| L1
    I3 -.->|"web store"| L1
    W3 -.->|"web store"| L1
    M3 -.->|"web store"| L1

    AND --> P
    IOS --> P
    WIN --> P
    MAC --> P

    P{"Any URL candidates?"} -->|no| E2([Reject: no openable URL candidates])
    P -->|yes| Q{"Next candidate type?"}
    Q -->|"function fallback"| R["Invoke fallback function"] --> G
    Q -->|"URL string"| O["openURL(index, url, timeout)"]
    O --> F{Opened?}
    F -->|yes| G(["Resolve AppOpenedBy:<br/>'intent' · 'universal' · 'scheme' · 'fallback' · 'store'"])
    F -->|no| H{"Candidates remaining?"}
    H -->|yes| Q
    H -->|no| E3(["Reject: all attempted URLs failed<br/>(error lists every tried URL)"])

    subgraph openURL["openURL · app-switch detection"]
        T0["Register blur + visibilitychange listeners"] --> T1{"Document focused?"}
        T1 -->|no| T2["restoreFocus:<br/>window ⭢ body ⭢ hidden input"]
        T1 -->|yes| T3
        T2 --> T3{"Environment?"}
        T3 -->|cordova| T4["InAppBrowser.open / window.open ('_system')"]
        T3 -->|browser| T5{"userActivation active<br/>or first attempt?"}
        T5 -->|yes| T6["top.location.href = url"]
        T5 -->|no| T7["Hidden anchor + synthetic click"]
        T6 --> T8["+ hidden iframe (removed after 500ms)"]
        T7 --> T8
        T4 --> T9
        T8 --> T9{"blur / hidden fired?"}
        T9 -->|"yes ⭢ wait focus"| T10([resolve: app opened])
        T9 -->|"no, until timeout"| T11([reject: app not detected])
    end

    O -.->|delegates to| T0
```

```js
import LaunchKit from 'web-launch-kit'

const openedBy = await LaunchKit.app({
  android: {
    scheme: 'myapp://profile/42',
    packageName: 'com.example.myapp',
    allowAppStore: true,
    allowWebStore: true,
    language: 'ko', // 웹스토어 UI 언어
    country: 'KR',  // 생략하면 language 에서 유도됩니다 (region 서브태그 → Intl.Locale.maximize())
  },
  ios: {
    universal: 'https://example.com/profile/42',
    scheme: 'myapp://profile/42',
    bundleId: 'com.example.myapp', // 스토어 폴백용 trackId 로 변환됩니다
    allowAppStore: true,
  },
})

console.log(openedBy) // "universal" | "scheme" | "intent" | "fallback" | "store"
```

플랫폼별 필드: 안드로이드는 `intent` / `scheme` / `packageName` / `fallback` /
`allowIntent`(scheme ⇄ intent는 서로에게서 유도됩니다), iOS는 `universal` / `scheme` / `bundleId` / `trackId`, Windows는
`scheme` / `packageFamilyName` / `productId`, macOS는 `scheme` / `bundleId` / `trackId`를
받습니다. 모두 `fallback`, `timeout`, `allowAppStore`, `allowWebStore`, `language`,
`country`를 함께 받습니다.

`language` / `country`는 **웹스토어** 후보에만 적용됩니다 — Google Play와 Microsoft
Store에서는 `hl` / `gl` 파라미터, App Store에서는 국가 경로 세그먼트와 `l` 파라미터로
반영됩니다. `country`를 생략하면 `language`에서 유도합니다. region 서브태그가 우선하고
(`ko-KR` → `KR`), 없으면 런타임이 지원하는 환경에서 `Intl.Locale.maximize()`를
사용합니다. 둘 다 실패하면 국가를 붙이지 않고 스토어의 자체 위치 추정에 맡깁니다 —
잘못된 국가는 "이 지역에서 사용할 수 없음" 페이지로 이어질 수 있어 생략이 안전한
기본값입니다. 네이티브 앱스토어 스킴(`market://`, `itms-apps://` 등)은 건드리지
않습니다. OS가 기기 로케일로 알아서 렌더링합니다.

`onAttempt`는 각 후보 시도 직전에 동기로 호출됩니다. 대기 UI를 여기서 그리세요 — 그러지
않으면 타임아웃 동안 화면에 아무 변화가 없습니다.

```js
await LaunchKit.app({
  android: { scheme: 'myapp://profile/42', packageName: 'com.example.myapp', allowWebStore: true },
  onAttempt({ by, index, total }) {
    setStatus(by === 'store' ? '스토어로 이동합니다' : '앱을 여는 중… (' + (index + 1) + '/' + total + ')')
  },
})
```

이미 진행 중인 호출이 있으면 **같은 프로미스를 반환**합니다. 연타해도 두 번째 체인이 첫 번째
내비게이션을 덮어쓰는 일이 없습니다.

안드로이드와 iOS는 `assumeAllowedInApp`을 추가로 받습니다. 파트너 화이트리스트로 동작하는
인앱 브라우저(예: 웨이보)에 앱이 등록되어 있을 때만 `true`로 선언하세요. 그러면 그 환경에서
scheme·유니버설 링크 후보가 유지됩니다. 완전히 차단된 웹뷰나 OS 버전 요구사항은 이 옵션으로
우회되지 않습니다.

## 통신 인텐트

```js
import LaunchKit from 'web-launch-kit'

await LaunchKit.telephone({ to: '+821012345678' })

await LaunchKit.message({ to: '+821012345678', body: 'hello' })

await LaunchKit.mail({
  to: ['a@example.com', 'b@example.com'],
  cc: 'c@example.com',
  subject: 'Hi',
  body: 'from web-launch-kit',
})
```

## 파일 선택기

```js
import LaunchKit from 'web-launch-kit'

// 파일 (가능하면 showOpenFilePicker, 아니면 <input type=file> 폴백)
const files = await LaunchKit.filepicker({ accept: ['image/*', '.pdf'], multiple: true })

// 디렉터리 (재귀 탐색, webkitRelativePath 가 채워집니다)
const tree = await LaunchKit.filepicker({ directory: true })
```

취소하면 `[]`로 resolve합니다. `cancel` 이벤트가 있는 엔진은 즉시 알려주고, 나머지는 값이 빈
상태로 포커스가 돌아오는 것으로 판별하므로 조금 더 걸립니다.

## 지도

`map()`은 검색어·좌표·경로 중 하나를 받아 현재 OS에 맞는 URL을 만듭니다
(iOS/macOS는 `maps://`, 안드로이드는 `geo:`, Windows는 `bingmaps:`). 웹에서는 Google Maps로
폴백합니다.

```js
import LaunchKit from 'web-launch-kit'

// 장소 검색
await LaunchKit.map({ query: 'Seoul City Hall' })

// 라벨이 붙은 핀으로 좌표 표시
await LaunchKit.map({ coordinate: [37.5665, 126.9780], label: 'Seoul City Hall', zoom: 15 })

// 경로 안내 (origin 을 생략하면 현재 위치가 기본값)
await LaunchKit.map({ directions: { destination: 'Seoul Station', origin: [37.5665, 126.9780] } })
```

`query` / `coordinate` / `directions` 중 하나만 주세요. 여러 개가 설정되면 `directions`,
`coordinate`, `query` 순으로 우선합니다. `coordinate`와 함께 준 `label`은 iOS/macOS/Windows에서
이름 붙은 핀으로 표시되고, 안드로이드에서는 무시됩니다 — Google Maps 외의 `geo:` 핸들러가
라벨 형식을 검색어로 잘못 해석하기 때문입니다. 안드로이드 `geo:`에는 표준 경로 안내가 없어서
경로는 Google Maps 폴백을 쓰고, Windows도 지도 앱이 단종되어 `bingmaps:`가 대개 웹 폴백으로
넘어갑니다.

## 콘솔에서 테스트하기

DevTools 콘솔에서 실행 메서드를 호출하면 페이지에 포커스도, 사용자 activation도 없는
상태가 됩니다. 둘 다 프로그램으로는 되돌릴 수 없어서 시도가 실패하고 앱 전환 감지도 볼 것이
없습니다. 같은 호출을 클릭 핸들러 안에서 하면 정상 동작합니다.

`debug`를 켜면 화면 이동 직전에 정지합니다. 재개 버튼을 누르면 포커스와 activation이
돌아와서 콘솔에서도 실제 탭과 동일하게 동작합니다.

```js
LaunchKit.debug = true

await LaunchKit.app({ ios: { scheme: 'myapp://profile/42' } })
```

그 외에는 꺼두세요. 모든 실행 메서드가 같은 지점을 지나므로 `telephone`, `message`,
`mail`, `map`에서도 후보마다 한 번씩 정지합니다.

## 시스템 설정

```js
import LaunchKit from 'web-launch-kit'

if (LaunchKit.utils.canOpenSetting) {
  await LaunchKit.setting(LaunchKit.SettingType.Network)
}
```

## 인앱 브라우저 탈출

`escapeWebview()`는 URL — 기본값은 현재 페이지 — 을 외부 기본 브라우저에서 다시 열어,
페이지가 갇혀 있는 인앱 웹뷰에서 탈출합니다.

```js
import LaunchKit from 'web-launch-kit'

if (LaunchKit.utils.canEscapeWebview) {
  await LaunchKit.escapeWebview()
}

// 현재 페이지 대신 특정 URL을 내보낼 수도 있습니다
await LaunchKit.escapeWebview({ url: 'https://example.com/checkout' })
```

경로는 환경에 따라 결정됩니다. 카카오톡은 전용 `kakaotalk://web/openExternal` 스킴을
제공하고, LINE은 공식 문서화된 `openExternalBrowser=1` 쿼리 파라미터를 지원합니다 —
둘 다 안드로이드와 iOS에서 동작합니다. 그 외 웹뷰는 OS 경로로 폴백합니다. 안드로이드는
Chrome을 고정한 `intent://` URL(원본 URL이 `S.browser_fallback_url`로 실려서 Chrome이
없는 기기는 제자리에 머뭅니다), iOS는 비공개 `x-safari-` 스킴입니다 — iOS 15와 17+에서
동작하고 16에서는 동작하지 않으며, 기본 브라우저 설정과 무관하게 항상 Safari를 열고,
Meta 계열 웹뷰(Facebook, Instagram) 안에서는 차단됩니다. http(s) URL만 다시 열 수
있습니다. 웹뷰 밖이거나 사용 가능한 경로가 없으면(완전 차단 웹뷰, iOS 16, 데스크톱)
프로미스가 reject됩니다 — 버튼 노출은 `utils.canEscapeWebview`로 게이트하세요.

---

## 참고

- **딥링크에는 실제 사용자 제스처가 필요합니다.** 유니버설 링크와 커스텀 스킴은 프로그램에서
  임의로 호출하거나 동일 출처 컨텍스트에서 호출하면 신뢰할 수 없습니다 — 앱을 여는 대신 웹으로
  폴백합니다. `app()`은 클릭/탭 핸들러 안에서 호출하세요.
- **`app()`이 반환하는 것은 경로이지 실행 보증이 아닙니다.** 감지는 OS별 타임아웃을 둔
  포커스·가시성 휴리스틱에 기반합니다. `AppOpenedBy`가 반환됐다는 건 그 후보가 시도되었고
  페이지가 백그라운드로 전환된 것처럼 보였다는 뜻이지, 확정된 실행 확인은 아닙니다.
- **`utils.getTrackId` / `getProductId`는 비동기**이고 1시간 캐시됩니다. 페이지 초기화 때
  한 번 호출해두면 `app()`이 id를 인라인으로 조회하지 않습니다. `app()`은 사용자 제스처 안에서
  실행돼야 하므로, id가 없으면 `await`으로 user activation을 잃는 대신 동기로 조회합니다.
  `trackId` / `productId`를 직접 주면 조회 자체가 생략됩니다. `getProductId`는 선택적
  `language` / `country`를 추가로 받아 Microsoft 카탈로그의 언어와 마켓을 고정합니다 —
  조회 성공 여부가 마켓에 따라 달라질 수 있으니 `app()`에 넘길 값과 동일하게 주어야
  프리워밍된 캐시가 같은 마켓을 커버합니다. 생략하면 웹스토어 country와 같은 방식으로
  유도됩니다: 명시 region 서브태그 → 런타임이 지원하면 `Intl.Locale.maximize()` →
  `en-US` / `US`. `getTrackId`는 로케일이 필요 없습니다 — iTunes lookup은 마켓과 무관합니다.
- **스토어 id 조회는 외부 API에 의존합니다**(iTunes Lookup, Microsoft display catalog).
  1시간 캐시되며 실패는 예외가 아니라 `undefined`로 resolve됩니다.
- **인앱 브라우저는 후보 단위로 걸러집니다.** 실행이 차단된 웹뷰(WeChat, QQ, Qzone, Baidu,
  그리고 파트너가 아닌 웨이보) 안에서는 커스텀 스킴·`intent://`·`market://` 같은 스토어 스킴이
  타임아웃을 소진하지 않고 미리 제외됩니다. 그래서 체인이 곧바로 `fallback` / 웹스토어로
  떨어집니다. 화이트리스트에 등록된 파트너 앱은 `assumeAllowedInApp: true`로 되돌립니다.
- **`allowIntent: false`는 안드로이드의 `intent://` 경로를 제외합니다.** 유도된 `intent://`에는
  `S.browser_fallback_url`이 실립니다 — `fallback`에 URL을 주면 그 URL, 아니면 `packageName`이
  있을 때 스토어입니다. 그래서 그 이동은 브라우저가 첫 시도 안에서 직접 처리합니다. 앱이 없는
  사용자를 스토어로 보내는 가장 빠른 경로지만, 동시에 첫 시도가 항상 어딘가에 도달하므로 그
  뒤의 순수 스킴은 실행되지 않습니다. `allowIntent: false`로 이 경로를 아예 건너뛰면 순서를
  체인이 결정합니다 — 스킴, `fallback`, 그리고 허용한 스토어 순입니다. 직접 넘긴 `intent`도 같이
  제외되지만, 거기서 파싱한 scheme·`packageName`·`fallback`은 그대로 사용됩니다.
- **`map()`은 각 후보에 OS별 타임아웃**을 사용하고, `app()`처럼 성공한 경로를 반환합니다.
- **웹 폴백은 내비게이션 시점에 resolve합니다.** `fallback`이나 웹스토어 후보는 문서 자체를
  교체하므로 기다릴 앱 전환이 없습니다. 이동을 시작하는 즉시 resolve하며, 이동이 성공한 뒤에
  reject되는 일이 없습니다.
- **예상 밖의 내비게이션도 결과로 확정됩니다.** 앱이 설치되지 않은 유니버설 링크, 브라우저
  폴백이 실행된 intent처럼 실제 페이지 이동으로 바뀌는 후보는 타임아웃 전에 문서가 내려가
  결과가 유실됐습니다. 이제 `pagehide`가 해당 후보를 resolve합니다. 앱 전환은 `pagehide` 없이
  `hidden`만 발생하므로 두 경우는 구분됩니다. resolve는 언로드 중에 실행되며, 그 시점에도
  `sendBeacon`은 정상 전송됩니다.

## 브라우저 지원

**IE 9**까지 동작합니다.
