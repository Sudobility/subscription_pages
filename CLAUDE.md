# subscription_pages

> **Git policy — never auto-commit or auto-push.** Run `git commit`, `git push`,
> or publish only when the user explicitly asks in that turn.

Subscription pages for web and React Native apps from one source:
`SubscriptionByDurationPage`, `SubscriptionByOfferPage`, the RevenueCat
`SubscriptionAdapter` that `@sudobility/subscription_lib` injects, and the
subscription providers. `README.md` shows how an app wires them. It replaced
`subscription_pages_rn` (plan `sudobility/plans/ui.md`, decision 20).

- **Import UI only from `@sudobility/ui`** (`/components`,
  `/components/subscription`): no `react-dom`, `react-native`,
  `@sudobility/components(-rn)`, `@sudobility/design`, DOM element (`<div>`,
  `<p>`), `window` or `navigator`. ESLint enforces it. The contract types
  (`ui/src/components/**/contract.ts`) are what both platforms accept, so a
  typecheck here is the check for both. Need something the contract lacks?
  Add it to `@sudobility/components` and `@sudobility/components-rn`,
  regenerate the contract in `ui`, never a platform file here.
- Non-UI libraries stay: `@sudobility/subscription_lib`, `@sudobility/types`,
  and (only under `/firebase`) `@sudobility/auth_lib/auth-js` and
  `@sudobility/di/info`. All run on both platforms.
- Behavior that differs by device is a branch on `UI_PLATFORM`, in the same
  file (the default `currentPlatform`, `src/pages/currentPlatform.ts`).
  **How the adapter bills is not ours to branch on**: `@sudobility/payments`
  decides by platform file (Apple on iOS/macOS, Google on Android,
  RevenueCat Web Billing on the web and Windows).
- **What an app uses** (`payments/docs/app-migration.md` is the recipe):
  `configureSubscriptionPayments({ keys, siteUrl })`,
  `createSubscriptionAdapter(options?)`, `setSubscriptionUser` /
  `clearSubscriptionUser` / `hasSubscriptionUser`. No store named, no
  platform file. `usesNativeIap` defaults to the platform in
  `createSubscriptionAdapter`. `configureSubscriptionPayments` also
  registers the one `onReturnFromCheckout` listener that calls
  `refreshSubscription()` (Windows); calling it again replaces the listener.
- **0.1.10 is breaking for anyone on the former names**: the deprecated
  aliases are removed (plan `sudobility/plans/payments.md`, step 5):
  `configureRevenueCatAdapter`, `createRevenueCatAdapter`,
  `set|clear|hasRevenueCatUser`, `defaultRevenueCatStore`, the
  `…RevenueCatRN…` set, `configure|createStoreAdapter` /
  `configure|createWebAdapter` and their user functions, the `store`
  option and the `RevenueCatStore` / `RevenueCat…Options` types.
  `payments/docs/app-migration.md` (l) lists the replacement for each. Do
  not bring one back; `tests/exports.test.ts` lists every export and the
  removed names.
- **`src/adapters/revenuecat.ts` is a mapper over `@sudobility/payments`**
  (a required peer) to subscription_lib's `SubscriptionAdapter`. **No
  source file names either RevenueCat SDK, not even in a comment or a
  message** (write "the web SDK" / "the store SDK"):
  `tests/purchases-js-sdk.test.ts` holds it; the SDKs stay optional peers
  that apps install and `payments` loads.
- **The mapper keeps what the two former backends did**, and must go on
  doing so: `SUBSCRIPTION_PAYMENTS_OPTIONS` (the SDK configured *as* the
  first user on the stores, `setEmail`, the shared anonymous web id, an
  overtaken web sign-in still applied), no plans on the stores before a
  user, a failed read logged (`[revenuecat-rn]` / `[revenuecat-web]`) and
  reported as empty, the SDK's own error rethrown (not the library's
  wrapper; a cancel too), `currency` not forwarded, the default
  subscription option only, no management URL in a purchase result, the
  old messages (two of them still name the former functions: "Call
  setStoreUser() first." / "Call setRevenueCatUser() first."; changing the
  words is a behaviour change, so they stay until someone decides
  otherwise). `payments/docs/mapping.md`, "Differences", lists them;
  `tests/revenuecat-payments.test.ts` holds them against the real library
  with only the SDK modules stubbed.
- On Windows the library's `purchase` opens
  `<siteUrl>/<lang>/checkout?kind=subscription&…` and the mapper rejects
  with `checkoutContinuesElsewhere(message)`
  (`src/adapters/checkout-elsewhere.ts`; `checkoutOpenedMessage`,
  `checkoutOpenFailedMessage`, `language`, `workspaceId` options). Both
  pages turn a rejection into a notice or an error with `purchaseFeedback`:
  an info `Alert` above the plans, never in `error`. Without a host message
  the error is marked `localized: false` and the pages ask `t` for
  `checkout_opened` (`CHECKOUT_OPENED_TEXT`); a browser that did not open
  (the library's `browser-open-failed`, read by `checkoutOpenFailedUrl`)
  is an error from `t('checkout_open_failed')` with `{{url}}`. An error a
  host raises with `checkoutContinuesElsewhere(message)` is shown as it
  is. The adapter's methods are closures, so spreading it or taking a
  method off it works.
- **`src/checkout.ts` is the web `/<lang>/checkout` route**:
  `useCheckoutRequest(location)`, `useCheckoutRedirect` / `CheckoutRoute`
  (router-agnostic: the app passes `location` and `navigate`),
  `subscriptionCheckoutProps(request)` → the pages' `initialOfferId` /
  `initialPackageId`. The parsing is `@sudobility/payments`'
  (`parseCheckoutUrl`, `resolveCheckoutTarget`); `consumables_pages` holds
  the same file, keep the two alike. No `window`: the location is an
  argument. Without a `language` option the route takes it from the URL:
  the segment before `/checkout`, else the first path segment
  (`languageOfPath`), else `en`. `adapters/revenuecat.ts` and `checkout.ts` are the only files
  that import `@sudobility/payments` (`tests/purchases-js-sdk.test.ts`).
- Tests run `@sudobility/payments` for real (`vitest.config.ts` inlines it
  so SDK mocks reach it). `tests/payments-platform.ts` points its `./store`
  at the platform file Metro would pick; the store SDK's `require` is
  answered through `Module._load`.
- Entries: `.` (no optional peer, statically), `./adapters`
  (`src/adapters/index.ts`: the adapter functions, the checkout-elsewhere
  helpers and `purchaseFeedback`, with no `@sudobility/ui` and no React, so
  an app's Jest test or a non-UI module can load it; keep UI out of
  `src/adapters/`) and `./firebase`
  (`LazySubscriptionProvider`, needs `auth_lib`). Each has a `react-native`
  condition to `src`. `tests/exports.test.ts` walks the import graph to hold
  this.
- `SubscriptionProviderWrapper` is not exported; `LazySubscriptionProvider`
  loads it with `React.lazy` (its own chunk on the web).
- Colors are the theme's semantic classes only (`border-border`, `bg-card`,
  `bg-primary/10`, `bg-warning/10`) or the components' `color` props. Never a
  literal palette class or a `@sudobility/design` color token.
- Before `@sudobility/ui` is published, test against the sibling working
  trees: build them, then from `~/projects`
  `ui/scripts/dev-sync.sh mail_box_components,mail_box_components_rn,ui,building_blocks,building_blocks_rn,payments subscription_pages`
  (`payments` only while its version here is unpublished).
  A `bun install` here replaces the copies; run it again after one.
- Build is plain `tsc` + `scripts/fix-esm-imports.mjs`; styling is Tailwind
  class names the host app compiles (NativeWind on React Native, which reads
  `src` through the `react-native` condition).

    bun run test:unit   # vitest (never `bun test`)
    bun run verify      # typecheck + lint + test:unit + build

Tests (`tests/`) render the real web components in jsdom and stub the
subscription primitives; `vi.mock('@sudobility/ui')` sets `UI_PLATFORM`
(`tests/phone.test.tsx` runs as iOS).
