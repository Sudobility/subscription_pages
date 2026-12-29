/**
 * `@sudobility/subscription_pages`: one source for web and React Native.
 * `LazySubscriptionProvider` (needs `@sudobility/auth_lib`) is at
 * `@sudobility/subscription_pages/firebase`.
 */
export {
  SubscriptionByDurationPage,
  type SubscriptionByDurationPageProps,
  SubscriptionByOfferPage,
  type SubscriptionByOfferPageProps,
  getCurrentSubscriptionPlatform,
} from './pages';

// RevenueCat adapter (implements subscription_lib's SubscriptionAdapter).
// Inject via initializeSubscription({ adapter: createRevenueCatAdapter() }).
export {
  configureRevenueCatAdapter,
  createRevenueCatAdapter,
  setRevenueCatUser,
  clearRevenueCatUser,
  hasRevenueCatUser,
  defaultRevenueCatStore,
  type RevenueCatStore,
  type RevenueCatAdapterOptions,
  type RevenueCatConfigureOptions,
  configureRevenueCatRNAdapter,
  createRevenueCatRNAdapter,
  setRevenueCatRNUser,
  clearRevenueCatRNUser,
  hasRevenueCatRNUser,
  type RevenueCatRNAdapterOptions,
} from './adapters';

export {
  SafeSubscriptionContext,
  STUB_SUBSCRIPTION_VALUE,
  useSafeSubscription,
  type SubscriptionContextValue,
} from './providers';
