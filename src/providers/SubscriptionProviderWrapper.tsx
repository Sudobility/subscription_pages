/**
 * Subscription Provider Wrapper
 *
 * Integrates the subscription provider of `@sudobility/ui/components/subscription`
 * with auth and sets up the RevenueCat user (this package's adapter, which
 * bills through the store or the web as the device does).
 */

import {
  type ComponentProps,
  type ComponentType,
  type ReactNode,
  useEffect,
  useRef,
} from 'react';
import {
  SubscriptionProvider as ContractSubscriptionProvider,
  useSubscriptionContext,
} from '@sudobility/ui/components/subscription';
import { useAuthUser } from '@sudobility/auth_lib/auth-js';
import { getInfoService } from '@sudobility/di/info';
import { InfoType } from '@sudobility/types';
// refreshSubscription is agnostic business logic (subscription_lib); the
// RevenueCat user setters are this package's own adapter functions.
import { refreshSubscription } from '@sudobility/subscription_lib';
import { setRevenueCatUser, clearRevenueCatUser } from '../adapters';
import { SafeSubscriptionContext } from './SafeSubscriptionContext';

// Contract gap: both platforms' SubscriptionProvider take
// `onError(error: Error)`, but the ui contract generator drops a callback
// whose parameter is not a primitive. Widen the contract type by that one
// prop until the contract carries it.
const SubscriptionProvider = ContractSubscriptionProvider as ComponentType<
  ComponentProps<typeof ContractSubscriptionProvider> & {
    onError?: (error: Error) => void;
  }
>;

interface SubscriptionProviderWrapperProps {
  children: ReactNode;
  entityId?: string;
  apiKey: string;
}

const handleSubscriptionError = (error: Error) => {
  try {
    getInfoService().show(
      'Subscription Error',
      error.message,
      InfoType.ERROR,
      5000
    );
  } catch {
    // InfoService not available - log to console
    console.error('[Subscription]', error.message);
  }
};

/**
 * Bridge that provides context and configures RevenueCat user.
 */
function SubscriptionBridge({
  children,
  entityId,
}: {
  children: ReactNode;
  entityId?: string;
}) {
  const user = useAuthUser();
  const context = useSubscriptionContext();
  const entityIdRef = useRef<string | null>(null);

  useEffect(() => {
    const shouldSetUser = user && !user.isAnonymous && entityId;

    if (shouldSetUser && entityId !== entityIdRef.current) {
      entityIdRef.current = entityId;
      // Set user for both the subscription provider and subscription_lib
      context.initialize(entityId, user.email || undefined);
      setRevenueCatUser(entityId, user.email || undefined)
        .then(() => {
          // Refresh subscription_lib data after user is set
          refreshSubscription();
        })
        .catch((error: unknown) => {
          // The store SDK's logIn can reject; report it the way every other
          // subscription error is.
          handleSubscriptionError(
            error instanceof Error
              ? error
              : new Error('Failed to set subscription user')
          );
        });
    } else if (!shouldSetUser && entityIdRef.current) {
      entityIdRef.current = null;
      void clearRevenueCatUser();
    }
  }, [user, entityId, context]);

  return (
    <SafeSubscriptionContext.Provider value={context}>
      {children}
    </SafeSubscriptionContext.Provider>
  );
}

export function SubscriptionProviderWrapper({
  children,
  entityId,
  apiKey,
}: SubscriptionProviderWrapperProps) {
  const user = useAuthUser();

  return (
    <SubscriptionProvider
      apiKey={apiKey}
      userEmail={user?.email || undefined}
      onError={handleSubscriptionError}
    >
      <SubscriptionBridge entityId={entityId}>{children}</SubscriptionBridge>
    </SubscriptionProvider>
  );
}

export default SubscriptionProviderWrapper;
