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
  file: the default `currentPlatform` (`src/pages/currentPlatform.ts`) and
  how the adapter bills (`src/adapters/revenuecat.ts`: the store through
  `react-native-purchases` on iOS/Android/macOS, RevenueCat Web Billing
  through `@revenuecat/purchases-js` on the web and Windows). The two
  backends are plain modules (`revenuecat-store.ts`, `revenuecat-web.ts`),
  not platform files.
- Both SDKs are optional peers loaded on first use inside a `try`
  (`import()` / `require()`), so Metro and the web bundlers treat them as
  optional. Never import either statically.
- Entries: `.` (no optional peer, statically) and `./firebase`
  (`LazySubscriptionProvider`, needs `auth_lib`). Each has a `react-native`
  condition to `src`. `tests/exports.test.ts` walks the import graph to hold
  this.
- `SubscriptionProviderWrapper` is not exported; `LazySubscriptionProvider`
  loads it with `React.lazy` (its own chunk on the web).
- Colors are the theme's semantic classes only (`border-border`, `bg-card`,
  `bg-primary/10`, `bg-warning/10`) or the components' `color` props. Never a
  literal palette class or a `@sudobility/design` color token.
- The subscription_pages_rn names (`configureRevenueCatRNAdapter`, …) are
  `@deprecated` aliases that always bill through the store. Remove them once
  `mail_box_rn` and `sudojo_app_rn` use the web names.
- Before `@sudobility/ui` is published, test against the sibling working
  trees: build them, then from `~/projects`
  `ui/scripts/dev-sync.sh mail_box_components,mail_box_components_rn,ui,building_blocks,building_blocks_rn subscription_pages`.
  A `bun install` here replaces the copies; run it again after one.
- Build is plain `tsc` + `scripts/fix-esm-imports.mjs`; styling is Tailwind
  class names the host app compiles (NativeWind on React Native, which reads
  `src` through the `react-native` condition).

    bun run test:unit   # vitest (never `bun test`)
    bun run verify      # typecheck + lint + test:unit + build

Tests (`tests/`) render the real web components in jsdom and stub the
subscription primitives; `vi.mock('@sudobility/ui')` sets `UI_PLATFORM`
(`tests/phone.test.tsx` runs as iOS).
