/**
 * Loader for the RevenueCat store SDK (`react-native-purchases`), native build
 * (iOS, Android, macOS, Windows), picked by Metro over `purchases-sdk.ts`.
 *
 * The SDK is an optional peer: it is `require`d inside a `try`, so an app that
 * bills only on the web (Windows) need not install it.
 */

// The literal `require` is what Metro bundles.
declare const require: (id: string) => any;

// RevenueCat RN SDK - typed `any` since the module may not be installed.
export type PurchasesSDK = any;

/** The store SDK, or null when react-native-purchases is not installed. */
export function loadPurchasesSdk(): PurchasesSDK | null {
  try {
    return require('react-native-purchases').default;
  } catch (e) {
    console.warn('[subscription] react-native-purchases not available:', e);
    return null;
  }
}
