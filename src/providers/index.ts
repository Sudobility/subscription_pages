// Reachable from the package root: no auth dependency.
export {
  SafeSubscriptionContext,
  STUB_SUBSCRIPTION_VALUE,
  useSafeSubscription,
  type SubscriptionContextValue,
} from './SafeSubscriptionContext';

// LazySubscriptionProvider is NOT re-exported here: it reads the signed-in
// user from @sudobility/auth_lib, an optional peer, and Metro bundles
// everything the root barrel imports. It is exported from
// `@sudobility/subscription_pages/firebase` (../firebase.ts).
//
// SubscriptionProviderWrapper is intentionally NOT exported:
// LazySubscriptionProvider lazy-imports it.
