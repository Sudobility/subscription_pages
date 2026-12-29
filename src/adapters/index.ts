/**
 * RevenueCat adapter (subscription_lib's SubscriptionAdapter): the store on
 * iOS, Android and macOS, RevenueCat Web Billing on the web and Windows.
 */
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
  // Deprecated: the names @sudobility/subscription_pages_rn exported.
  configureRevenueCatRNAdapter,
  createRevenueCatRNAdapter,
  setRevenueCatRNUser,
  clearRevenueCatRNUser,
  hasRevenueCatRNUser,
  type RevenueCatRNAdapterOptions,
} from './revenuecat';
