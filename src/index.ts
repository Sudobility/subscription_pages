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

// The RevenueCat adapter (subscription_lib's SubscriptionAdapter), over
// @sudobility/payments:
//   configureSubscriptionPayments({ keys, siteUrl });
//   initializeSubscription({ adapter: createSubscriptionAdapter() });
// Also at `@sudobility/subscription_pages/adapters`, without the pages.
export {
  configureSubscriptionPayments,
  createSubscriptionAdapter,
  setSubscriptionUser,
  clearSubscriptionUser,
  hasSubscriptionUser,
  type SubscriptionPaymentsConfig,
  type SubscriptionAdapterOptions,
  SUBSCRIPTION_PAYMENTS_OPTIONS,
  checkoutContinuesElsewhere,
  isCheckoutElsewhere,
  checkoutOpenFailedUrl,
  CHECKOUT_OPENED_TEXT,
  CHECKOUT_OPEN_FAILED_TEXT,
  type CheckoutElsewhereError,
} from './adapters';

// The web checkout route (`/<lang>/checkout`), where Windows sends buyers.
export {
  CheckoutRoute,
  useCheckoutRedirect,
  useCheckoutRequest,
  subscriptionCheckoutProps,
  parseCheckoutUrl,
  resolveCheckoutTarget,
  type CheckoutRedirect,
  type CheckoutRedirectOptions,
  type CheckoutRequest,
  type CheckoutTarget,
  type CheckoutTargetOptions,
  type CheckoutUrlInput,
} from './checkout';

export {
  SafeSubscriptionContext,
  STUB_SUBSCRIPTION_VALUE,
  useSafeSubscription,
  type SubscriptionContextValue,
} from './providers';
