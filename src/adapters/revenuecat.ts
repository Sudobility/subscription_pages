/**
 * RevenueCat adapter: subscription_lib's `SubscriptionAdapter`, written on
 * `@sudobility/payments`.
 *
 * `@sudobility/payments` reaches the store and loads its SDK: Apple in-app
 * purchase on iOS and macOS, Google Play on Android, RevenueCat Web Billing
 * on the web and Windows. The platform decides; this file maps the
 * library's types to `SubscriptionAdapter` and keeps what the two former
 * backends of this package did (their messages, what they report before a
 * user is set, what a failed read returns). No SDK is named here.
 *
 *     configureSubscriptionPayments({ keys, siteUrl });
 *     initializeSubscription({ adapter: createSubscriptionAdapter() });
 */

import {
  clearPaymentUser,
  configurePayments,
  getCustomerInfo,
  getOfferings,
  onReturnFromCheckout,
  hasPaymentUser,
  isPaymentsConfigured,
  isPaymentsError,
  paymentUserId,
  purchase,
  restorePurchases,
  setPaymentUser,
  usesNativeIap,
  type PaymentCustomerInfo,
  type PaymentKeys,
  type PaymentOffering,
  type PaymentsConfig,
} from '@sudobility/payments';
import { refreshSubscription } from '@sudobility/subscription_lib';
import type {
  AdapterCustomerInfo,
  AdapterOffering,
  AdapterOfferings,
  AdapterPurchaseParams,
  AdapterPurchaseResult,
  SubscriptionAdapter,
} from '@sudobility/subscription_lib';

import { checkoutContinuesElsewhere } from './checkout-elsewhere';

/** How purchases are billed: the platform store, or RevenueCat Web Billing. */
type Billing = 'store' | 'web';

/**
 * What `configurePayments` needs beside the keys for subscriptions to
 * behave as this package's own adapters always did (`@sudobility/payments`
 * `docs/mapping.md`, "Differences"): on the stores the SDK is configured
 * *as* the first user (no anonymous RevenueCat customer) and the email goes
 * to `setEmail`; on Web Billing the catalog is read as one shared anonymous
 * id and an overtaken sign-in is still applied.
 */
export const SUBSCRIPTION_PAYMENTS_OPTIONS = {
  storeSignIn: 'configure-as-user',
  storeEmail: 'email',
  webAnonymousUser: 'shared',
  webSupersededSignIn: 'apply',
} as const satisfies Omit<PaymentsConfig, 'keys'>;

/** How this platform bills: the store on iOS, Android and macOS. */
const platformStore = (): Billing => (usesNativeIap() ? 'store' : 'web');

/** Options for {@link createSubscriptionAdapter}. */
export interface SubscriptionAdapterOptions {
  /**
   * Whether an anonymous app user can subscribe (native in-app purchase,
   * where the store account is the buyer). `useIsUserSubscribable` reads it.
   * Defaults to the platform (true on iOS, Android and macOS); always false
   * on Web Billing.
   */
  usesNativeIap?: boolean;
  /** Windows: the language of the web checkout route ("en", "zh-hant"). */
  language?: () => string | undefined;
  /** Windows: the workspace the subscription is for, passed in the URL. */
  workspaceId?: () => string | undefined;
  /**
   * Windows: the notice shown once the checkout was opened in the browser,
   * already localized.
   */
  checkoutOpenedMessage?: () => string;
  /** Windows: the error shown when the browser could not be opened. */
  checkoutOpenFailedMessage?: (url: string) => string;
}

/** A web sign-in under way (a second call for the same user returns). */
let pendingWebUser: string | null = null;

// ---------------------------------------------------------------------------
// Mapping @sudobility/payments to SubscriptionAdapter

const noOfferings = (): AdapterOfferings => ({ all: {}, current: null });
const noCustomer = (): AdapterCustomerInfo => ({
  activeSubscriptions: [],
  entitlements: { active: {} },
});

function toOffering(offering: PaymentOffering): AdapterOffering {
  return {
    identifier: offering.identifier,
    metadata: offering.metadata,
    availablePackages: offering.availablePackages.map(pkg => {
      const { product } = pkg;
      // The default option only, as this adapter always reported.
      const option =
        product.defaultSubscriptionOptionId !== null
          ? product.subscriptionOptions?.[product.defaultSubscriptionOptionId]
          : undefined;
      return {
        identifier: pkg.identifier,
        packageType: pkg.packageType,
        product: {
          identifier: product.identifier,
          title: product.title,
          description: product.description,
          price: product.price,
          priceString: product.priceString,
          currencyCode: product.currencyCode,
          normalPeriodDuration: product.normalPeriodDuration,
          subscriptionOptions: option
            ? {
                [option.id]: {
                  id: option.id,
                  trial: option.trial,
                  introPrice: option.introPrice,
                },
              }
            : undefined,
        },
      };
    }),
  };
}

function toCustomerInfo(
  info: PaymentCustomerInfo,
  withManagementUrl: boolean
): AdapterCustomerInfo {
  const active: AdapterCustomerInfo['entitlements']['active'] = {};
  for (const [id, entitlement] of Object.entries(info.entitlements.active)) {
    active[id] = {
      identifier: entitlement.identifier,
      productIdentifier: entitlement.productIdentifier,
      expirationDate: entitlement.expirationDate,
      willRenew: entitlement.willRenew,
      store: entitlement.store,
    };
  }
  return {
    activeSubscriptions: info.activeSubscriptions,
    entitlements: { active },
    ...(withManagementUrl ? { managementUrl: info.managementUrl } : {}),
  };
}

/**
 * What the former backends rejected with: the SDK's own error, not the
 * library's wrapper around it.
 */
function sdkError(error: unknown): unknown {
  return isPaymentsError(error) &&
    (error.code === 'purchase-failed' || error.code === 'store-error')
    ? error.cause
    : error;
}

const USER_NOT_SET: Record<Billing, string> = {
  store: 'RevenueCat user not set. Call setStoreUser() first.',
  web: 'RevenueCat user not set. Call setRevenueCatUser() first.',
};
const LOG_TAG: Record<Billing, string> = {
  store: '[revenuecat-rn]',
  web: '[revenuecat-web]',
};

/** The adapter over `@sudobility/payments`, as the `store` backend spoke. */
function createMappedAdapter(
  store: Billing,
  options: SubscriptionAdapterOptions
): SubscriptionAdapter {
  const tag = LOG_TAG[store];

  async function readCustomer(): Promise<AdapterCustomerInfo> {
    // No customer before a user is set.
    if (!paymentUserId()) return noCustomer();
    try {
      return toCustomerInfo(await getCustomerInfo(), true);
    } catch (error) {
      console.error(`${tag} Failed to get customer info:`, sdkError(error));
      return noCustomer();
    }
  }

  return {
    async setUserId(userId: string | undefined, email?: string): Promise<void> {
      if (store === 'store') {
        if (userId) await setStoreUser(userId, email);
        else await clearStoreUser();
      } else if (userId) await setWebUser(userId, email);
      else clearWebUser();
    },

    async getOfferings(): Promise<AdapterOfferings> {
      // The store shows no plans until a user is set (the SDK is configured
      // as that user); Web Billing reads them anonymously.
      if (store === 'store' && !paymentUserId()) return noOfferings();
      try {
        // No currency: this adapter never passed one on.
        const offerings = await getOfferings();
        const all: AdapterOfferings['all'] = {};
        for (const [key, offering] of Object.entries(offerings.all)) {
          all[key] = toOffering(offering);
        }
        return {
          all,
          current: offerings.current ? toOffering(offerings.current) : null,
        };
      } catch (error) {
        console.error(`${tag} Failed to get offerings:`, sdkError(error));
        return noOfferings();
      }
    },

    getCustomerInfo: readCustomer,

    async purchase(
      params: AdapterPurchaseParams
    ): Promise<AdapterPurchaseResult> {
      if (!isPaymentsConfigured()) throw new Error('RevenueCat not configured');
      if (!paymentUserId()) throw new Error(USER_NOT_SET[store]);

      let outcome;
      try {
        outcome = await purchase({
          kind: 'subscription',
          packageId: params.packageId,
          offeringId: params.offeringId,
          // The named offering first, then every offering.
          offeringLookup: 'prefer',
          // Subscriptions never checked the buyer again around the checkout.
          userChangeCheck: 'none',
          ...(store === 'web' && params.customerEmail
            ? { customerEmail: params.customerEmail }
            : {}),
          language: options.language?.(),
          workspaceId: options.workspaceId?.(),
        });
      } catch (error) {
        if (isPaymentsError(error)) {
          if (error.code === 'no-user') throw new Error(USER_NOT_SET[store]);
          if (error.code === 'sdk-unavailable' && store === 'store') {
            throw new Error(
              error.message.replace(' is not installed', ' not available')
            );
          }
          if (
            error.code === 'browser-open-failed' &&
            options.checkoutOpenFailedMessage
          ) {
            throw new Error(options.checkoutOpenFailedMessage(error.url ?? ''));
          }
        }
        throw sdkError(error);
      }

      if (outcome.status === 'completed') {
        // No management URL in a purchase result, as before.
        return { customerInfo: toCustomerInfo(outcome.customerInfo, false) };
      }
      if (outcome.status === 'continues-in-browser') {
        // Windows: the checkout went on in the browser. The pages show this
        // as a notice, not as an error.
        // Without a sentence from the host the pages say it in the host's
        // language (`t('checkout_opened')`).
        const message = options.checkoutOpenedMessage?.();
        throw checkoutContinuesElsewhere(
          message ?? 'Checkout opened in your browser.',
          { url: outcome.url, localized: message !== undefined }
        );
      }
      // A cancelled purchase rejects with what the SDK threw, as before.
      throw outcome.cause ?? new Error('Purchase cancelled.');
    },

    async restorePurchases(): Promise<AdapterCustomerInfo> {
      // Web Billing has nothing to restore from: the customer is read again.
      if (store === 'web') return readCustomer();
      if (!paymentUserId()) return noCustomer();
      try {
        return toCustomerInfo(await restorePurchases(), true);
      } catch (error) {
        throw sdkError(error);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// The API an app uses. It names no store and wires no platform.

/** What {@link configureSubscriptionPayments} takes. */
export interface SubscriptionPaymentsConfig {
  /**
   * RevenueCat public keys, one per platform the app ships; the payment
   * library uses the one for the running platform. A platform without a
   * key sells nothing (see `isPaymentsConfigured`).
   */
  keys: PaymentKeys;
  /**
   * The web app's address (`https://example.com`). Windows opens its
   * checkout there (`<siteUrl>/<lang>/checkout?kind=subscription&…`);
   * unused elsewhere.
   */
  siteUrl?: string;
  /** Windows: how long a return from the browser still refreshes (30 min). */
  checkoutReturnWindowMs?: number;
}

let stopRefreshingOnReturn: (() => void) | null = null;

/**
 * Gives RevenueCat every platform's key at once, as subscriptions always
 * configured it ({@link SUBSCRIPTION_PAYMENTS_OPTIONS}). Call once at
 * start-up, before `initializeSubscription`. Nothing is loaded until first
 * use.
 *
 * On Windows it also reads the subscription again when the buyer comes
 * back from the browser checkout (`refreshSubscription`), so no app does.
 */
export function configureSubscriptionPayments(
  config: SubscriptionPaymentsConfig
): void {
  configurePayments({
    keys: config.keys,
    ...(config.siteUrl ? { siteUrl: config.siteUrl } : {}),
    ...(config.checkoutReturnWindowMs !== undefined
      ? { checkoutReturnWindowMs: config.checkoutReturnWindowMs }
      : {}),
    ...SUBSCRIPTION_PAYMENTS_OPTIONS,
  });
  stopRefreshingOnReturn?.();
  // Fires on Windows only. Offerings and the customer, then every
  // `useUserSubscription` / `useEntitlements` listener.
  stopRefreshingOnReturn = onReturnFromCheckout(() => {
    try {
      void Promise.resolve(refreshSubscription()).catch(() => undefined);
    } catch {
      // Subscriptions not initialized: nothing to refresh.
    }
  });
}

/**
 * The adapter for `initializeSubscription({ adapter })`: the platform's
 * store (the App Store on iOS and macOS, Google Play on Android, RevenueCat
 * Web Billing on the web and Windows).
 *
 * `usesNativeIap` defaults to the platform: true where the store account
 * is the buyer (iOS, Android, macOS), so an anonymous app user can
 * subscribe; false on Web Billing. Pass `usesNativeIap: false` in an app
 * whose users must sign in before subscribing on every platform.
 *
 * On Windows `purchase` opens the web checkout in the browser and rejects
 * with `checkoutContinuesElsewhere`, which the subscription pages show as a
 * notice in the host's language (`t('checkout_opened')`).
 */
export function createSubscriptionAdapter(
  options: SubscriptionAdapterOptions = {}
): SubscriptionAdapter {
  const store = platformStore();
  return {
    usesNativeIap:
      store === 'store' ? (options.usesNativeIap ?? usesNativeIap()) : false,
    ...createMappedAdapter(store, options),
  };
}

/** Makes `userId` the RevenueCat app user (on sign-in). */
export function setSubscriptionUser(
  userId: string,
  email?: string
): Promise<void> {
  return platformStore() === 'store'
    ? setStoreUser(userId, email)
    : setWebUser(userId, email);
}

/** Forgets the RevenueCat app user (on sign-out). */
export async function clearSubscriptionUser(): Promise<void> {
  if (platformStore() === 'store') await clearStoreUser();
  else clearWebUser();
}

/** Whether a RevenueCat app user is set. */
export function hasSubscriptionUser(): boolean {
  return hasPaymentUser();
}

// ---------------------------------------------------------------------------
// The user, as each backend set it

/** Makes `userId` the RevenueCat app user on the platform store. */
async function setStoreUser(userId: string, email?: string): Promise<void> {
  if (!isPaymentsConfigured()) {
    console.warn('[subscription] RevenueCat RN not configured');
    return;
  }
  try {
    await setPaymentUser(userId, email);
  } catch (error) {
    if (isPaymentsError(error) && error.code === 'sdk-unavailable') {
      // The store SDK is not installed: a warning, not a crash.
      console.warn(
        `[subscription] ${error.message.replace(' is not installed', ' not available')}:`,
        error.cause
      );
      console.warn('[subscription] RevenueCat RN not configured');
      return;
    }
    console.error('[subscription] Failed to set RevenueCat user:', error);
    throw error;
  }
}

/** Forgets the RevenueCat app user on the platform store. */
async function clearStoreUser(): Promise<void> {
  await clearPaymentUser();
}

/** Makes `userId` the RevenueCat app user on Web Billing. */
async function setWebUser(userId: string, email?: string): Promise<void> {
  if (!isPaymentsConfigured()) {
    console.warn('[subscription] RevenueCat not configured');
    return;
  }
  // The same user already set up, or being set up: nothing to do.
  if (paymentUserId() === userId && hasPaymentUser()) return;
  if (pendingWebUser === userId) return;

  pendingWebUser = userId;
  try {
    await setPaymentUser(userId, email);
  } finally {
    pendingWebUser = null;
  }
}

/** Forgets the RevenueCat app user on Web Billing. */
function clearWebUser(): void {
  // On Web Billing the library forgets the user before it first awaits.
  void clearPaymentUser();
}
