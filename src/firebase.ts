/**
 * Firebase-auth dependent exports: `@sudobility/subscription_pages/firebase`.
 *
 * Kept out of the package root because these read the signed-in user from
 * `@sudobility/auth_lib/auth-js` (the Firebase JS SDK, the same on web and
 * React Native), an optional peer only Firebase-auth apps install, and Metro
 * bundles everything the root barrel imports.
 */
export {
  LazySubscriptionProvider,
  type LazySubscriptionProviderProps,
} from './providers/LazySubscriptionProvider';
