# @sudobility/subscription_pages

Subscription / paywall pages for **web and React Native apps alike**: one
source, built only from `@sudobility/ui` (`/components`,
`/components/subscription`), which resolves to `@sudobility/components` on
web and `@sudobility/components-rn` on React Native. It composes the hooks of
`@sudobility/subscription_lib`, ships the RevenueCat `SubscriptionAdapter`
that library injects, and the subscription providers. Every color is one of
the theme's semantic classes, so the pages follow the app's theme and dark
mode. It replaces `@sudobility/subscription_pages_rn`.

Published to **GitHub Packages** (`@sudobility:registry=https://npm.pkg.github.com`).

## Peers

- always: `react`, `@sudobility/ui`, `@sudobility/subscription_lib`
  (and its `@tanstack/react-query`), `@sudobility/payments`,
  `@sudobility/types`, plus what
  `@sudobility/ui/components` needs on the platform: `@sudobility/components`
  and `@sudobility/design` on web; `@sudobility/components-rn`,
  `react-native` and `nativewind` on React Native;
- the SDK you bill through (optional; `@sudobility/payments` loads it on
  first use): `react-native-purchases` (store) or
  `@revenuecat/purchases-js` (web, Windows);
- for `/firebase` only: `@sudobility/auth_lib` and `@sudobility/di`.

## Exports

| Entry | Export | Purpose |
| ----- | ------ | ------- |
| `.` | `SubscriptionByDurationPage` (+ `Props`) | Paywall grouping packages by billing period, with a segmented control |
| `.` | `SubscriptionByOfferPage` (+ `Props`) | Paywall by offering (Free + each offering), with a per-offering duration list |
| `.` | `configureSubscriptionPayments`, `createSubscriptionAdapter` (+ `SubscriptionPaymentsConfig`, `SubscriptionAdapterOptions`) | Every platform's key at once, and the adapter for `initializeSubscription` |
| `.` | `setSubscriptionUser`, `clearSubscriptionUser`, `hasSubscriptionUser` | The RevenueCat app user (login / logout) |
| `.` | `CheckoutRoute`, `useCheckoutRedirect`, `useCheckoutRequest`, `subscriptionCheckoutProps`, `parseCheckoutUrl`, `resolveCheckoutTarget` | The web `/<lang>/checkout` route a Windows app sends buyers to |
| `.` | `isCheckoutElsewhere`, `checkoutContinuesElsewhere`, `checkoutOpenFailedUrl`, `CHECKOUT_OPENED_TEXT`, `CHECKOUT_OPEN_FAILED_TEXT` | The Windows "checkout continues in the browser" rejection, for a page of the app's own |
| `.` | `SUBSCRIPTION_PAYMENTS_OPTIONS` | What `configureSubscriptionPayments` gives `@sudobility/payments` beside the keys |
| `.` | `getCurrentSubscriptionPlatform` | The `SubscriptionPlatform` this build runs on |
| `.` | `SafeSubscriptionContext`, `useSafeSubscription`, `STUB_SUBSCRIPTION_VALUE`, `SubscriptionContextValue` | Subscription context with stub defaults |
| `./adapters` | the adapter functions and types above, `SUBSCRIPTION_PAYMENTS_OPTIONS`, the checkout-elsewhere helpers, `purchaseFeedback` | The adapter without the pages: no `@sudobility/ui`, no React (a non-UI module, an app's Jest test) |
| `./firebase` | `LazySubscriptionProvider` (+ `Props`) | Mounts the subscription provider for a signed-in Firebase user, a stub otherwise |

## Billing

The adapter is built on `@sudobility/payments`, which reaches the store of
the platform and loads its SDK. The platform decides; an app does not
choose:

- **store** on iOS, Android and macOS (`react-native-purchases`);
- **web** in a browser and on Windows (RevenueCat Web Billing,
  `@revenuecat/purchases-js`; Windows has no store, and checks out in the
  browser).

```ts
import {
  configureSubscriptionPayments,
  createSubscriptionAdapter,
  setSubscriptionUser,
  clearSubscriptionUser,
} from '@sudobility/subscription_pages';
import { initializeSubscription } from '@sudobility/subscription_lib';

// Once, at start-up. Every platform's key at once; this platform's is used.
configureSubscriptionPayments({
  keys: { ios, macos, android, web, windows },
  siteUrl: 'https://example.com', // Windows opens its checkout here
});
initializeSubscription({
  adapter: createSubscriptionAdapter({
    language: () => i18n.language, // Windows: the checkout route's language
  }),
  freeTier: { packageId: 'free', name: 'Free' },
});

// On sign-in / sign-out (or let subscription_lib call the adapter's setUserId).
await setSubscriptionUser(user.uid, user.email);
await clearSubscriptionUser();
```

An app names no store and has no per-platform file for this.
`createSubscriptionAdapter`'s `usesNativeIap` (whether an anonymous app user
can subscribe) defaults to the platform: true on iOS, Android and macOS,
where the store account is the buyer, false on the web and Windows. Pass
`usesNativeIap: false` to require sign-in everywhere.

**Windows.** The adapter's `purchase` opens
`<siteUrl>/<lang>/checkout?kind=subscription&workspace=…&package=…&offering=…`
in the browser and rejects with `checkoutContinuesElsewhere`. Both pages
show that as an info notice above the plans, never as an error, in the
host's language: they ask `t` for `checkout_opened` and, when the browser
could not be opened, `checkout_open_failed` (`{{url}}` is the address),
with English fallbacks. When the app is active again within 30 minutes
`configureSubscriptionPayments` calls `refreshSubscription()`. No app code
is involved. Options for Windows: `language`, `workspaceId`, and (for an
app without these pages) `checkoutOpenedMessage`,
`checkoutOpenFailedMessage`.

**The web checkout route.** A web app serves `/<lang>/checkout`:

```tsx
<Route path="checkout" element={
  <CheckoutRoute location={location} subscriptionPath="subscription"
    navigate={path => navigate(path, { replace: true })} />
} />

// on the subscription page
const request = useCheckoutRequest(location);
<SubscriptionByOfferPage {...props} {...subscriptionCheckoutProps(request)} />
```

`CheckoutRoute` sends the buyer to `/<lang>/<subscriptionPath>?kind=…&package=…`
(`creditsPath` for an app that also sells credits; `onWorkspace`, `enabled`,
`fallbackPath`); the page opens on that offering with the package outlined
(`initialOfferId`, `initialPackageId`). Without a `language` prop the
language is the URL's own (the path's first segment), `en` only when it
has none. Nothing is bought by arriving.
Sign-in and workspace switching stay with the app.

**0.1.10 is a breaking release for anyone on the former names.** They
are removed: `configureRevenueCatAdapter`, `createRevenueCatAdapter`,
`setRevenueCatUser`, `clearRevenueCatUser`, `hasRevenueCatUser`,
`defaultRevenueCatStore`, the `…RevenueCatRN…` set, and the types
`RevenueCatStore`, `RevenueCatAdapterOptions`, `RevenueCatConfigureOptions`,
`RevenueCatRNAdapterOptions`; so is the `store` option (the platform
decides). `@sudobility/payments` `docs/app-migration.md` has the recipe
and, in section (l), the replacement for each name. Note that
`createSubscriptionAdapter` defaults `usesNativeIap` to the platform,
where `createRevenueCatAdapter` defaulted to false.

The store backend returns no offerings until a user is set; the pages refetch
once the user settles. Web billing loads the catalog anonymously.

## Setup in a web app

1. Add the package to Tailwind's `content`:
   `'./node_modules/@sudobility/subscription_pages/dist/**/*.js'`.
2. Wrap the app (Firebase auth):

   ```tsx
   import { LazySubscriptionProvider } from '@sudobility/subscription_pages/firebase';

   <LazySubscriptionProvider apiKey={REVENUECAT_API_KEY} entityId={entityId}>
     <App />
   </LazySubscriptionProvider>
   ```

   The provider is lazy-loaded, so the RevenueCat SDK stays out of the main
   chunk until someone signs in.

3. Render a page:

   ```tsx
   <SubscriptionByDurationPage
     onNavigateToLogin={(offerId, packageId) => navigate('/login')}
     userId={user?.uid}
     userEmail={user?.email}
     featuresByPackage={{ pro_monthly: ['Unlimited projects'] }}
     freeFeatures={['3 projects']}
     t={(key, fallback) => t(key, { defaultValue: fallback })}
   />
   ```

## Setup in a React Native app

1. Add `'./node_modules/@sudobility/subscription_pages/{src,dist}/**/*.{js,ts,tsx}'`
   to Tailwind's `content` (NativeWind).
2. Put the page in a scrolling screen; it does not scroll by itself:

   ```tsx
   <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}>
     <SubscriptionByOfferPage onNavigateToLogin={openLogin} userId={userId} />
   </ScrollView>
   ```

## Page props

| Prop | Type | Description |
| ---- | ---- | ----------- |
| `onNavigateToLogin` | `(offerId?, packageId?) => void` | Required. A user who cannot subscribe yet pressed a CTA |
| `userId`, `userEmail` | `string` | The subscriber |
| `featuresByPackage` | `Record<string, string[]>` | Features per `packageId` |
| `freeFeatures` | `string[]` | Features of the free tier |
| `title` | `string` | Default `"Choose Your Plan"` |
| `className` | `string` | Tailwind / NativeWind classes |
| `currentPlatform` | `SubscriptionPlatform` | Default: the running platform (`getCurrentSubscriptionPlatform()`) |
| `networkClient`, `baseUrl`, `token`, `testMode` | | Backend subscription lookup |
| `t` | `(key, fallback) => string` | Translation; every label goes through it |
| `getFeaturesByPackageId`, `getFeaturesByEntitlement` | | Duration page: feature lookup (before `featuresByPackage`) |
| `renderOfferingContent` | `(offerId) => ReactNode` | Offer page: describes a paid offering (a bare string is wrapped in `Text`) |
| `initialOfferId` | `string` | Offer page: offering selected on mount |

CTAs follow `useIsUserSubscribable()` (there is no `isLoggedIn` prop): not
subscribable → "Try it for Free" / "Log in to Continue"; no subscription →
Free is current, paid plans "Subscribe"; subscribed → "Manage" / "Change
Subscription" open the management URL (`openUrl`: a new tab on the web, the
system on React Native).

When `networkClient`, `baseUrl`, `token` and `userId` are set and the user
can subscribe, the page asks the backend for the subscription (admitting a
native-IAP guest); if it was bought on another platform it shows where,
instead of the purchase UI.

## Migrating from `@sudobility/subscription_pages_rn`

- Import from `@sudobility/subscription_pages`; `LazySubscriptionProvider`
  from `@sudobility/subscription_pages/firebase` (unchanged path suffix).
  Change the Tailwind `content` path.
- `configureRevenueCatRNAdapter` / `createRevenueCatRNAdapter({ usesNativeIap })`
  are gone (0.1.10): use `configureSubscriptionPayments({ keys, siteUrl })` /
  `createSubscriptionAdapter()`, which bill through the store on
  iOS/Android/macOS and Web Billing on Windows by themselves.

## Migrating from `@sudobility/subscription_pages` 0.0.x (web)

- `LazySubscriptionProvider` moved to `@sudobility/subscription_pages/firebase`.
- `clearRevenueCatUser` is now `clearSubscriptionUser`, and returns a promise.
- The default `currentPlatform` is still Web in a browser.
- Peers: `@sudobility/ui` added; `@sudobility/components`, `@sudobility/design`
  and `react-dom` are no longer this package's peers (`@sudobility/ui`'s);
  `@revenuecat/purchases-js`, `auth_lib` and `di` became optional.

## Commands

    bun run test:unit   # vitest (never `bun test`)
    bun run verify      # typecheck + lint + test:unit + build

## License

BUSL-1.1
