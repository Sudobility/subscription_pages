/**
 * Lazy Subscription Provider
 *
 * For unauthenticated users it provides a stub context; for authenticated
 * users it mounts the real subscription provider and points RevenueCat at
 * `entityId`. The provider is loaded with `React.lazy`, so on the web the
 * RevenueCat SDK (~600KB) stays in its own chunk until someone signs in; a
 * Metro bundle has no chunks, and there it simply resolves.
 *
 * Exported from `@sudobility/subscription_pages/firebase`.
 */

import { type ReactNode, Suspense, lazy } from 'react';
import { useIsLoggedIn } from '@sudobility/auth_lib/auth-js';
import {
  SafeSubscriptionContext,
  STUB_SUBSCRIPTION_VALUE,
} from './SafeSubscriptionContext';

const SubscriptionProviderWrapper = lazy(
  () => import('./SubscriptionProviderWrapper')
);

function StubSubscriptionProvider({ children }: { children: ReactNode }) {
  return (
    <SafeSubscriptionContext.Provider value={STUB_SUBSCRIPTION_VALUE}>
      {children}
    </SafeSubscriptionContext.Provider>
  );
}

export interface LazySubscriptionProviderProps {
  children: ReactNode;
  /** Entity ID to use as RevenueCat subscriber */
  entityId?: string;
  /** RevenueCat API key */
  apiKey: string;
}

/**
 * Wrapper for SubscriptionProvider that only loads it when the user is
 * authenticated. For unauthenticated users, provides a stub context so hooks
 * don't throw.
 */
export function LazySubscriptionProvider({
  children,
  entityId,
  apiKey,
}: LazySubscriptionProviderProps) {
  const isAuthenticated = useIsLoggedIn();

  if (!isAuthenticated) {
    return <StubSubscriptionProvider>{children}</StubSubscriptionProvider>;
  }

  return (
    <Suspense
      fallback={<StubSubscriptionProvider>{children}</StubSubscriptionProvider>}
    >
      <SubscriptionProviderWrapper entityId={entityId} apiKey={apiKey}>
        {children}
      </SubscriptionProviderWrapper>
    </Suspense>
  );
}

export default LazySubscriptionProvider;
