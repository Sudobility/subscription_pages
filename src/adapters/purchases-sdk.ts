/**
 * Loader for the RevenueCat store SDK (`react-native-purchases`), web build.
 *
 * Browsers have no store SDK: this always reports it unavailable. The native
 * build (`purchases-sdk.native.ts`, picked by Metro) requires the module.
 * Keeping the `require` out of this file matters: web bundlers (Vite's
 * dependency optimizer, esbuild) follow a literal `require`, and web apps
 * often have react-native-purchases installed as an unmet optional peer,
 * which they then fail to parse.
 */

// RevenueCat RN SDK - typed `any` since the module may not be installed.
export type PurchasesSDK = any;

/** The store SDK, or null where there is none (always, on web). */
export function loadPurchasesSdk(): PurchasesSDK | null {
  return null;
}
