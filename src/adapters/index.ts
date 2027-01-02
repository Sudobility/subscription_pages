/**
 * RevenueCat adapter (subscription_lib's SubscriptionAdapter): the store on
 * iOS, Android and macOS, RevenueCat Web Billing on the web and Windows.
 *
 * Also the package's `./adapters` entry: the adapter and what a refused
 * purchase says, without the pages' UI (no `@sudobility/ui`, no React).
 */
export {
  configureSubscriptionPayments,
  createSubscriptionAdapter,
  setSubscriptionUser,
  clearSubscriptionUser,
  hasSubscriptionUser,
  SUBSCRIPTION_PAYMENTS_OPTIONS,
  type SubscriptionPaymentsConfig,
  type SubscriptionAdapterOptions,
} from './revenuecat';
export {
  checkoutContinuesElsewhere,
  isCheckoutElsewhere,
  checkoutOpenFailedUrl,
  purchaseFeedback,
  CHECKOUT_OPENED_TEXT,
  CHECKOUT_OPEN_FAILED_TEXT,
  type CheckoutElsewhereError,
} from './checkout-elsewhere';
