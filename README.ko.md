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
| `LaunchKit.escapeWebview(options?)` | `Promise<EscapeWebviewResult>` | URL(기본값은 현재 페이지)을 외부 브라우저에서 다시 열어 인앱 웹뷰에서 탈출 |
| `LaunchKit.utils` | object | `canOpenIntent` / `canOpenUniversal` / `canOpenSetting` / `canEscapeWebview` / `userActivation` getter와 비동기 `getTrackId(bundleId)` / `getProductId(packageFamilyName, language?, country?)` |

`AppOpenedBy`는 `"scheme"`, `"universal"`, `"intent"`, `"fallback"`, `"store"` 중 하나입니다.

`app()`과 `map()`은 `LaunchError`로 reject합니다 — 필드 두 개가 붙은 실제 `Error`입니다.

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| `code` | `"unsupported-os" \| "no-candidates" \| "all-failed"` | 실패 사유 |
| `attempted` | `readonly LaunchAttempt[]` | 시도한 모든 후보의 `{ by, url, index, total }` |

---

## 사용법

```js
// ESM
import LaunchKit from 'web-launch-kit'

// CommonJS — 번들이 `exports: "named"`로 빌드되어 싱글턴은 `.default`에 있습니다
const { default: LaunchKit } = require('web-launch-kit')
```

```html
<!-- UMD: 전역은 네임스페이스 객체입니다 -->
<script src="https://unpkg.com/web-launch-kit/dist/launch-kit.umd.min.js"></script>
<script>
    document.querySelector('#call').addEventListener('click', function () {
        window.LaunchKit.default.telephone({to: '+821012345678'})
    })
</script>
```

옵션 객체마다 이름이 붙은 타입이 있고, `SettingType`은 값 export입니다.

```ts
import LaunchKit, {SettingType, type AppOpenOptions, type AppOpenedBy} from 'web-launch-kit'

const openedBy: AppOpenedBy = await LaunchKit.app({
  ios: {universal: 'https://example.com/profile/42', bundleId: 'com.example.myapp'},
} satisfies AppOpenOptions)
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
`country`, `storeParams`를 함께 받습니다.

`language` / `country`는 **웹스토어** 후보에만 적용됩니다 — Google Play와 Microsoft
Store에서는 `hl` / `gl` 파라미터, App Store에서는 국가 경로 세그먼트와 `l` 파라미터로
반영됩니다. `country`를 생략하면 `language`에서 유도합니다. region 서브태그가 우선하고
(`ko-KR` → `KR`), 없으면 런타임이 지원하는 환경에서 `Intl.Locale.maximize()`를
사용합니다. 둘 다 실패하면 국가를 붙이지 않고 스토어의 자체 위치 추정에 맡깁니다 —
잘못된 국가는 "이 지역에서 사용할 수 없음" 페이지로 이어질 수 있어 생략이 안전한
기본값입니다. 네이티브 앱스토어 스킴(`market://`, `itms-apps://` 등)은 건드리지
않습니다. OS가 기기 로케일로 알아서 렌더링합니다.

`storeParams`는 해당 플랫폼이 만드는 **모든 스토어 URL**에 추가 쿼리 파라미터를
붙입니다(키·값은 여기서 URL 인코딩됩니다) — 네이티브 스토어 스킴, 웹스토어 페이지,
그리고 `intent://`가 `S.browser_fallback_url`로 품는 스토어 폴백까지. intent의
`package=` 절은 절대 건드리지 않습니다. 파라미터 이름은 호출자의 것입니다:
`language` / `country`와 달리 이것은 스토어마다 철자만 다른 한 개념이 아니라 — Play의
`referrer`는 설치 후 앱이 회수하는 인계 채널, Apple의 `ct` / `pt`는 분석 라벨,
Microsoft의 `cid`는 캠페인 id — 킷이 매핑할 공통 개념 자체가 없습니다.

```js
await LaunchKit.app({
  android: { scheme: 'myapp://', packageName: 'com.example.myapp', allowWebStore: true,
             storeParams: { referrer: 'mysrc=campaign-7' } },
  windows: { productId: '9NCB4Z0TZ6RR', allowAppStore: true,
             storeParams: { cid: 'campaign-7' } },
})
```

`detectInstalled`는 시도 시퀀스 전에 Chrome의 `navigator.getInstalledRelatedApps()`에
설치 여부를 묻습니다(Android 전용. 페이지의 `<link rel="manifest">`가
`related_applications`에 `packageName`을 선언하고, 앱의 `assetlinks.json`이 이
오리진을 선언해야 합니다). 물어봐야 무의미한 조건 — API 없음, manifest 없음,
`packageName` 없음 — 은 전부 동기로 확인하므로 미지원 환경은 한 틱도 쓰지 않고,
200ms 안에 오지 않은 답은 무시됩니다.

- `'auto'`(기본): 긍정 답만 신뢰합니다. 설치 확정이면 스토어 후보를 제거해 설치된
  사용자가 스토어로 새지 않게 합니다. 빈 답은 아무것도 바꾸지 않습니다 — assetlinks가
  이 오리진을 선언하지 않은 앱은 설치돼 있어도 빈 답으로 읽히기 때문입니다.
- `'strict'`: 빈 답을 *미설치 확정*으로 신뢰합니다 — scheme / intent 후보를 건너뛰고
  타임아웃 대기 없이 스토어를 엽니다. 앱의 assetlinks가 이 오리진을 선언한 것이
  확실할 때만 켜세요.
- `'off'`: 묻지 않습니다.

`onAttempt`는 각 후보 시도 직전에 동기로 호출됩니다. 대기 UI를 여기서 그리세요 — 그러지
않으면 타임아웃 동안 화면에 아무 변화가 없습니다. `detectInstalled`의 신뢰된 답이
시퀀스를 바꿨다면 각 attempt에 `detected: 'api'`가, 기존 휴리스틱이 판정 중이면
`detected: 'timeout'`이 실립니다. 감지가 적용되지 않은 곳에서는 필드가 없습니다.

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

DevTools 콘솔에서 호출하면 포커스도 user activation도 없어 시도가 실패하고, 앱 전환 감지가
관측할 것이 없습니다. `debug`를 켜면 이동 직전 `debugger`에서 멈추고, resume을 누르면 둘 다
돌아와 실제 탭처럼 동작합니다.

```js
LaunchKit.debug = true

await LaunchKit.app({ ios: { scheme: 'myapp://profile/42' } })
```

평소에는 꺼 두세요 — 모든 실행 메서드에서, 후보마다 한 번씩 멈춥니다.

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

어느 문으로 나갔는지, 실제로 나간 것이 관측됐는지를 함께 돌려줍니다.

```ts
{ route: 'kakaotalk' | 'line' | 'intent' | 'x-safari', url: string, verified: boolean }
```

LINE은 `verified`가 `false`입니다. LINE 경로는 현재 페이지를 http(s) URL로 이동시키는
방식이라, 힌트를 무시한 앱과 존중한 앱이 겉으로 완전히 같습니다. 탈출을 시도한 것이지
확인한 것이 아닙니다.

경로는 환경에 따라 결정됩니다. 카카오톡은 전용 `kakaotalk://web/openExternal` 스킴을
제공하고, LINE은 공식 문서화된 `openExternalBrowser=1` 쿼리 파라미터를 지원합니다 —
둘 다 안드로이드와 iOS에서 동작합니다. 그 외 웹뷰는 OS 경로로 폴백합니다. 안드로이드는
Chrome을 고정한 `intent://` URL, iOS는 비공개 `x-safari-` 스킴입니다 — iOS 15와 17+
에서 동작하고 16에서는 동작하지 않으며, 기본 브라우저 설정과 무관하게 항상 Safari를 열고,
Meta 계열 웹뷰(Facebook, Instagram) 안에서는 차단됩니다.

안드로이드 인텐트에는 `S.browser_fallback_url`을 **넣지 않습니다**. 여기서 폴백할 URL은
탈출을 시도한 그 페이지뿐인데, 인텐트를 열지 못하는 웹뷰는 그 페이지를 다시 불러오고
다시 탈출을 시도해 끝없이 반복하기 때문입니다. 키가 없으면 실패한 인텐트는 페이지를
제자리에 두고 프로미스가 `escape-failed`로 reject됩니다. 그때 앱을 그 자리에서 여는 것이
호출자의 몫입니다.

같은 이유로 방금 한 탈출을 되풀이하지 않습니다.

```js
await LaunchKit.escapeWebview({ cooldown: 5000 })  // 기본 3000, 0이면 해제
```

`escape-cooldown`은 루프의 정확한 형태에서만 발생합니다 — **같은 URL**, 시간 창 안,
그리고 엔진이 **제스처가 전혀 쓰이지 않았다고 명확히 보고**할 때. 그 밖에는 전부 통과합니다.
URL이 다르면 통과, activation을 보고하지 않는 엔진이면 통과, 무엇보다 사용자가 직접 누른
경우는 그 누름이 transient activation을 싣고 오므로 통과합니다. 제자리로 돌아와 다시 열린
페이지는 거부되고, 다시 시도하는 사람은 거부되지 않습니다.

http(s) URL만 다시 열 수 있습니다. 웹뷰 밖이거나 사용 가능한 경로가 없으면(완전 차단 웹뷰,
iOS 16, 데스크톱) 프로미스가 reject됩니다 — 버튼 노출은 `utils.canEscapeWebview`로
게이트하세요.

---

## 참고

- **딥링크는 실제 사용자 제스처에서 가장 잘 열립니다.** 가능하면 `app()`은 클릭/탭 핸들러
  안에서 호출하세요. activation은 경로를 고르는 힌트로만 읽으며, 시도 여부를 판정하는 근거로는
  쓰지 않습니다 — `app()`은 언제나 시도합니다. 최상위 네비게이션은 activation이 전혀 없어도
  OS까지 도달하고, 제스처가 없다고 거부되는 것은 앵커와 iframe 경로뿐입니다.
  `utils.userActivation`(`'active' | 'sticky' | 'none' | 'unknown'`)으로 같은 값을 읽습니다.
- **`app()`이 반환하는 것은 경로이지 실행 보증이 아닙니다.** 감지는 OS별 타임아웃을 둔
  포커스·가시성 휴리스틱입니다. 반환된 `AppOpenedBy`는 그 후보가 시도되었고 페이지가
  백그라운드로 전환된 것처럼 보였다는 뜻입니다.
- **스토어 id는 미리 받아 두세요.** `utils.getTrackId` / `getProductId`는 외부 API(iTunes
  Lookup, Microsoft display catalog)를 호출하고, 1시간 캐시되며, 실패는 `undefined`로
  resolve됩니다. 페이지 초기화 때 한 번 호출하거나 `trackId` / `productId`를 직접 주세요.
  `app()` 안에서는 제스처를 잃지 않으려고 `await` 대신 동기로 조회합니다. `getProductId`에는
  `app()`에 넘길 `language` / `country`를 그대로 주세요. 마켓에 따라 조회 성공 여부가 달라집니다.
- **인앱 브라우저는 후보 단위로 걸러집니다.** 실행이 차단된 웹뷰(WeChat, QQ, Qzone, Baidu,
  그리고 파트너가 아닌 웨이보) 안에서는 죽은 후보가 타임아웃을 소진하지 않고 미리 제외되어
  체인이 곧바로 `fallback` / 웹스토어로 떨어집니다. 화이트리스트에 등록된 파트너 앱은
  `assumeAllowedInApp: true`로 되돌립니다.
- **`allowIntent: false`는 안드로이드의 `intent://` 경로를 제외합니다.** 유도된 intent에는
  `S.browser_fallback_url`이 실려서 그 이동을 브라우저가 첫 시도 안에서 처리합니다. 앱이 없는
  사용자를 스토어로 보내는 가장 빠른 길이지만, 첫 시도가 항상 어딘가에 도달하므로 그 뒤의 순수
  스킴은 실행되지 않습니다. 끄면 순서를 체인이 정합니다 — 스킴, `fallback`, 허용한 스토어 순.
  직접 넘긴 `intent`도 함께 제외되지만 거기서 파싱한 scheme·`packageName`·`fallback`은
  그대로 씁니다.
- **이동하는 후보는 내비게이션 시점에 resolve합니다.** `fallback`과 웹스토어 후보는 문서를
  교체하므로 기다릴 앱 전환이 없습니다. 앱이 설치되지 않은 유니버설 링크나 브라우저 폴백이
  실행된 intent처럼 예상 밖의 이동으로 바뀐 후보도 `pagehide`가 resolve합니다. 앱 전환은
  `pagehide` 없이 `hidden`만 발생하므로 두 경우는 구분됩니다.

## 브라우저 지원

**IE 9**까지 동작합니다. 다만 IE에는 `Promise`가 없으므로 폴리필이 필요합니다 — 모든 메서드가
Promise를 반환합니다.
