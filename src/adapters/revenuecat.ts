/**
 * RevenueCat adapter: subscription_lib's `SubscriptionAdapter`, for web and
 * React Native from one API.
 *
 * Two ways to bill, chosen by the device:
 *
 * - **store** (iOS, Android, macOS): the platform store through
 *   `react-native-purchases`;
 * - **web** (browser, Windows): RevenueCat Web Billing through
 *   `@revenuecat/purchases-js` (Windows has no store).
 *
 * The default follows `UI_PLATFORM`; an app passes `store` to override it
 * (a macOS build that bills on the web, for instance). Both SDKs are
 * optional peers loaded on first use, so an app installs only the one it
 * bills through.
 *
 * Inject it via
 * `configureRevenueCatAdapter(key); initializeSubscription({ adapter: createRevenueCatAdapter() })`.
 */

import { UI_PLATFORM } from '@sudobility/ui';
import type { SubscriptionAdapter } from '@sudobility/subscription_lib';

import {
  clearStoreUser,
  configureStoreAdapter,
  createStoreAdapter,
  hasStoreUser,
  setStoreUser,
} from './revenuecat-store';
import {
  clearWebUser,
  configureWebAdapter,
  createWebAdapter,
  hasWebUser,
  setWebUser,
} from './revenuecat-web';

/** How purchases are billed: the platform store, or RevenueCat Web Billing. */
export type RevenueCatStore = 'store' | 'web';

/** The default for this device: the store on iOS, Android and macOS. */
export function defaultRevenueCatStore(): RevenueCatStore {
  return UI_PLATFORM === 'ios' ||
    UI_PLATFORM === 'android' ||
    UI_PLATFORM === 'macos'
    ? 'store'
    : 'web';
}

/** Options for {@link configureRevenueCatAdapter}. */
export interface RevenueCatConfigureOptions {
  /** How to bill; by default the device's ({@link defaultRevenueCatStore}). */
  store?: RevenueCatStore;
}

/** Options for {@link createRevenueCatAdapter}. */
export interface RevenueCatAdapterOptions {
  /**
   * How to bill; by default the one `configureRevenueCatAdapter` chose, or
   * the device's.
   */
  store?: RevenueCatStore;
  /**
   * Whether an anonymous app user can subscribe (native in-app purchase,
   * where the store account is the buyer). `useIsUserSubscribable` reads it.
   * Defaults to false; only meaningful with `store: 'store'`.
   */
  usesNativeIap?: boolean;
}

let activeStore: RevenueCatStore | null = null;
const current = (): RevenueCatStore => activeStore ?? defaultRevenueCatStore();

/**
 * Set the RevenueCat API key (the store key on iOS/Android/macOS, the Web
 * Billing key on the web and Windows). Call before initializing
 * subscription_lib; the SDK loads when first needed.
 */
export function configureRevenueCatAdapter(
  revenueCatApiKey: string,
  options: RevenueCatConfigureOptions = {}
): void {
  activeStore = options.store ?? defaultRevenueCatStore();
  if (activeStore === 'store') configureStoreAdapter(revenueCatApiKey);
  else configureWebAdapter(revenueCatApiKey);
}

/** Create the adapter for `initializeSubscription({ adapter })`. */
export function createRevenueCatAdapter(
  options: RevenueCatAdapterOptions = {}
): SubscriptionAdapter {
  if (options.store) activeStore = options.store;
  if (current() === 'store') {
    return createStoreAdapter({ usesNativeIap: options.usesNativeIap });
  }
  return { ...createWebAdapter(), usesNativeIap: false };
}

/** Make `userId` the RevenueCat app user (on login). */
export function setRevenueCatUser(
  userId: string,
  email?: string
): Promise<void> {
  return current() === 'store'
    ? setStoreUser(userId, email)
    : setWebUser(userId, email);
}

/** Forget the RevenueCat app user (on logout). */
export async function clearRevenueCatUser(): Promise<void> {
  if (current() === 'store') await clearStoreUser();
  else clearWebUser();
}

/** Whether a RevenueCat app user is set. */
export function hasRevenueCatUser(): boolean {
  return current() === 'store' ? hasStoreUser() : hasWebUser();
}

/** Clears the chosen store (tests). */
export function resetRevenueCatAdapterForTests(): void {
  activeStore = null;
}

// ---------------------------------------------------------------------------
// Names @sudobility/subscription_pages_rn exported. They always bill through
// the store, as they did there.

/** @deprecated Use {@link RevenueCatAdapterOptions}. */
export type RevenueCatRNAdapterOptions = Omit<
  RevenueCatAdapterOptions,
  'store'
>;

/** @deprecated Use `configureRevenueCatAdapter(key, { store: 'store' })`. */
export function configureRevenueCatRNAdapter(revenueCatApiKey: string): void {
  configureRevenueCatAdapter(revenueCatApiKey, { store: 'store' });
}

/** @deprecated Use `createRevenueCatAdapter({ store: 'store', usesNativeIap })`. */
export function createRevenueCatRNAdapter(
  options?: RevenueCatRNAdapterOptions
): SubscriptionAdapter {
  return createRevenueCatAdapter({ ...options, store: 'store' });
}

/** @deprecated Use {@link setRevenueCatUser}. */
export const setRevenueCatRNUser = setStoreUser;
/** @deprecated Use {@link clearRevenueCatUser}. */
export const clearRevenueCatRNUser = clearStoreUser;
/** @deprecated Use {@link hasRevenueCatUser}. */
export const hasRevenueCatRNUser = hasStoreUser;
