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
  (and its `@tanstack/react-query`), `@sudobility/types`, plus what
  `@sudobility/ui/components` needs on the platform: `@sudobility/components`
  and `@sudobility/design` on web; `@sudobility/components-rn`,
  `react-native` and `nativewind` on React Native;
- the SDK you bill through (optional, loaded on first use):
  `react-native-purchases` (store) or `@revenuecat/purchases-js` (web);
- for `/firebase` only: `@sudobility/auth_lib` and `@sudobility/di`.

## Exports

| Entry | Export | Purpose |
| ----- | ------ | ------- |
| `.` | `SubscriptionByDurationPage` (+ `Props`) | Paywall grouping packages by billing period, with a segmented control |
| `.` | `SubscriptionByOfferPage` (+ `Props`) | Paywall by offering (Free + each offering), with a per-offering duration list |
| `.` | `configureRevenueCatAdapter`, `createRevenueCatAdapter` | The adapter for `initializeSubscription` |
| `.` | `setRevenueCatUser`, `clearRevenueCatUser`, `hasRevenueCatUser` | The RevenueCat app user (login / logout) |
| `.` | `defaultRevenueCatStore`, `RevenueCatStore`, `RevenueCatAdapterOptions`, `RevenueCatConfigureOptions` | How this device bills |
| `.` | `getCurrentSubscriptionPlatform` | The `SubscriptionPlatform` this build runs on |
| `.` | `SafeSubscriptionContext`, `useSafeSubscription`, `STUB_SUBSCRIPTION_VALUE`, `SubscriptionContextValue` | Subscription context with stub defaults |
| `.` | `configureRevenueCatRNAdapter`, `createRevenueCatRNAdapter`, `setRevenueCatRNUser`, `clearRevenueCatRNUser`, `hasRevenueCatRNUser`, `RevenueCatRNAdapterOptions` | **Deprecated** subscription_pages_rn names (always the store) |
| `./firebase` | `LazySubscriptionProvider` (+ `Props`) | Mounts the subscription provider for a signed-in Firebase user, a stub otherwise |

## Billing

`createRevenueCatAdapter` bills the way the device does:

- **store** on iOS, Android and macOS (`react-native-purchases`);
- **web** in a browser and on Windows (RevenueCat Web Billing,
  `@revenuecat/purchases-js`; Windows has no store).

Pass `{ store: 'web' | 'store' }` to `configureRevenueCatAdapter` (or
`createRevenueCatAdapter`) to override it. Configure with the key that
matches: the store key, or the Web Billing key.

```ts
import { configureRevenueCatAdapter, createRevenueCatAdapter } from '@sudobility/subscription_pages';
import { initializeSubscription } from '@sudobility/subscription_lib';

configureRevenueCatAdapter(REVENUECAT_API_KEY);
initializeSubscription({
  // usesNativeIap: let an anonymous store user subscribe (store only).
  adapter: createRevenueCatAdapter({ usesNativeIap: true }),
  freeTier: { packageId: 'free', name: 'Free' },
});
```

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
  still work (deprecated); replace them with `configureRevenueCatAdapter` /
  `createRevenueCatAdapter({ usesNativeIap })`, which pick the store on
  iOS/Android/macOS and web billing on Windows by themselves.

## Migrating from `@sudobility/subscription_pages` 0.0.x (web)

- `LazySubscriptionProvider` moved to `@sudobility/subscription_pages/firebase`.
- `clearRevenueCatUser` returns a promise.
- The default `currentPlatform` is still Web in a browser.
- Peers: `@sudobility/ui` added; `@sudobility/components`, `@sudobility/design`
  and `react-dom` are no longer this package's peers (`@sudobility/ui`'s);
  `@revenuecat/purchases-js`, `auth_lib` and `di` became optional.

## Commands

    bun run test:unit   # vitest (never `bun test`)
    bun run verify      # typecheck + lint + test:unit + build

## License

BUSL-1.1
