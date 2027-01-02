/**
 * SubscriptionByDurationPage
 *
 * Subscription page that groups packages by billing duration (monthly,
 * yearly, etc.) and uses a SegmentedControl to switch between durations.
 * One source for web and React Native, built from `@sudobility/ui`.
 */

import { useState, useEffect } from 'react';
import { Alert, Row, Text, openUrl } from '@sudobility/ui/components';
import type {
  SubscriptionPlatform,
  SubscriptionPeriod,
  NetworkClient,
} from '@sudobility/types';
import {
  usePackagesByDuration,
  useUserSubscription,
  useBackendSubscription,
  useIsUserSubscribable,
  isSubscriptionNativeIap,
  getSubscriptionInstance,
  refreshSubscription,
} from '@sudobility/subscription_lib';
import type { PackageWithOffer } from '@sudobility/subscription_lib';
import {
  SubscriptionLayout,
  SubscriptionTile,
  SegmentedControl,
  type FreeTileConfig,
} from '@sudobility/ui/components/subscription';
import { CrossPlatformSubscriptionInfo } from '../components/CrossPlatformSubscriptionInfo';
import { purchaseFeedback } from '../adapters/checkout-elsewhere';
import { getCurrentSubscriptionPlatform } from './currentPlatform';

export interface SubscriptionByDurationPageProps {
  /** Callback when user needs to navigate to login. offerId and packageId are passed when a specific package CTA is clicked. */
  onNavigateToLogin: (offerId?: string, packageId?: string) => void;
  /** User ID for subscription lookup (undefined if not logged in) */
  userId?: string;
  /** User email for subscription operations */
  userEmail?: string;
  /** Features list for each package, keyed by packageId */
  featuresByPackage?: Record<string, string[]>;
  /** Callback to get features by offerId and packageId */
  getFeaturesByPackageId?: (offerId: string, packageId: string) => string[];
  /** Callback to get features by entitlement */
  getFeaturesByEntitlement?: (entitlement: string) => string[];
  /** Features for the free tier */
  freeFeatures?: string[];
  /** Custom title for the page */
  title?: string;
  /** Additional class names (Tailwind; NativeWind on React Native) */
  className?: string;
  /**
   * Current platform. Defaults to the platform the app is running on
   * (`UI_PLATFORM`: Web in a browser; iOS, Android, macOS; Windows bills
   * as Web).
   */
  currentPlatform?: SubscriptionPlatform;
  /** Network client for backend subscription fetch */
  networkClient?: NetworkClient;
  /** Backend API base URL */
  baseUrl?: string;
  /** Auth token for backend API */
  token?: string;
  /** Include sandbox purchases */
  testMode?: boolean;
  /**
   * Translation function for localizing labels. Falls back to the fallback
   * string if not provided.
   */
  t?: (key: string, fallback: string) => string;
  /**
   * If set, open on the duration that holds this package and mark its tile
   * as selected (the web checkout route: `useCheckoutRequest`). Nothing is
   * bought until the buyer presses its button.
   */
  initialPackageId?: string;
  /** The offering `initialPackageId` belongs to, when several hold it. */
  initialOfferId?: string;
}

export function SubscriptionByDurationPage({
  onNavigateToLogin,
  userId,
  userEmail,
  featuresByPackage,
  getFeaturesByPackageId,
  getFeaturesByEntitlement,
  freeFeatures,
  title = 'Choose Your Plan',
  className,
  currentPlatform = getCurrentSubscriptionPlatform(),
  networkClient,
  baseUrl,
  token,
  testMode,
  t: translate,
  initialPackageId,
  initialOfferId,
}: SubscriptionByDurationPageProps) {
  const loc = (key: string, fallback: string) =>
    translate ? translate(key, fallback) : fallback;

  // Whether this user can start a subscription purchase — the single source of
  // truth (subscription_lib), derived from the userId and whether the adapter
  // bills through native IAP. All subscription options gate on this.
  const isUserSubscribable = useIsUserSubscribable();

  const {
    packagesByDuration,
    availableDurations,
    isLoading: isLoadingPackages,
    error: packagesError,
    refetch: refetchPackages,
  } = usePackagesByDuration();

  const {
    subscription,
    isLoading: isLoadingSubscription,
    error: subscriptionError,
  } = useUserSubscription({ userId, userEmail });

  // Ordering fix for store billing (see SubscriptionByOfferPage): the store
  // adapter returns no offerings until an app-user id is set, and the packages
  // hook can fire before `useUserSubscription` sets it. Once the subscription
  // load settles, refetch if the durations came back empty. (Web billing
  // loads offerings anonymously, so there the first load already has them.)
  useEffect(() => {
    if (
      !isLoadingSubscription &&
      availableDurations.length === 0 &&
      !packagesError
    ) {
      refetchPackages();
    }
  }, [
    isLoadingSubscription,
    availableDurations.length,
    packagesError,
    refetchPackages,
  ]);

  // Backend subscription for platform detection. Only fetch when the user can
  // actually own a subscription (`isUserSubscribable`): any real account, plus
  // an anonymous guest on native IAP — never an anonymous guest on web
  // billing, whom the backend rejects. On native IAP the guest's token is
  // admitted by passing `nativeIap`, so a guest's own purchase is returned.
  const nativeIap = isSubscriptionNativeIap();
  const hasBackendConfig = !!(
    networkClient &&
    baseUrl &&
    token &&
    userId &&
    isUserSubscribable
  );
  const backendSub = useBackendSubscription(
    networkClient ?? ({} as NetworkClient),
    baseUrl ?? '',
    token ?? '',
    userId ?? '',
    { testMode, enabled: hasBackendConfig, nativeIap }
  );

  const subscriptionPlatform = backendSub.data?.platform ?? null;
  const isPlatformMatch =
    !subscriptionPlatform || subscriptionPlatform === currentPlatform;

  const [selectedDuration, setSelectedDuration] =
    useState<SubscriptionPeriod | null>(null);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [purchaseNotice, setPurchaseNotice] = useState<string | null>(null);
  const [isPurchasing, setIsPurchasing] = useState(false);

  const isInitialPackage = (pkg: { offerId: string; packageId: string }) =>
    initialPackageId !== undefined &&
    pkg.packageId === initialPackageId &&
    (initialOfferId === undefined || pkg.offerId === initialOfferId);
  // The duration of the package the page was opened on, until the buyer
  // picks another.
  const initialDuration =
    initialPackageId === undefined
      ? undefined
      : availableDurations.find(duration =>
          (packagesByDuration[duration] ?? []).some(pkg =>
            isInitialPackage({
              offerId: pkg.offerId,
              packageId: pkg.package.packageId,
            })
          )
        );

  // Set default duration once available
  const activeDuration =
    selectedDuration ?? initialDuration ?? availableDurations[0] ?? null;

  const isLoading = isLoadingPackages || isLoadingSubscription;
  const error = packagesError || subscriptionError;

  const handlePurchase = async (packageId: string, offeringId: string) => {
    try {
      setIsPurchasing(true);
      setPurchaseError(null);
      setPurchaseNotice(null);
      const service = getSubscriptionInstance();
      await service.purchase({
        packageId,
        offeringId,
        customerEmail: userEmail,
      });
      await refreshSubscription();
    } catch (err) {
      // Checkout went on outside the app (Windows: the adapter opened the
      // web checkout): something to tell the buyer, not a failure.
      const feedback = purchaseFeedback(err, loc);
      setPurchaseNotice(feedback.notice);
      setPurchaseError(feedback.error);
    } finally {
      setIsPurchasing(false);
    }
  };

  const getFreeTileConfig = (): FreeTileConfig | undefined => {
    if (!isUserSubscribable) {
      return {
        title: loc('free', 'Free'),
        price: '$0',
        features: freeFeatures ?? [],
        ctaButton: {
          label: loc('try_for_free', 'Try it for Free'),
          onClick: onNavigateToLogin,
        },
      };
    }

    const hasSubscription = subscription?.isActive && subscription.packageId;

    if (!hasSubscription) {
      // No active subscription - free is the current plan, no CTA
      return {
        title: loc('free', 'Free'),
        price: '$0',
        features: freeFeatures ?? [],
        topBadge: { text: loc('current', 'Current'), color: 'blue' },
      };
    }

    // Has a subscription - offer to manage
    return {
      title: loc('free', 'Free'),
      price: '$0',
      features: freeFeatures ?? [],
    };
  };

  const openManagementUrl = () => {
    if (subscription?.managementUrl) {
      // A new tab on the web; the system browser or store on React Native.
      void openUrl(subscription.managementUrl);
    }
  };

  const getPaidTileCta = (pkg: PackageWithOffer) => {
    if (!isUserSubscribable) {
      return {
        label: loc('login_to_continue', 'Log in to Continue'),
        onClick: () => onNavigateToLogin(pkg.offerId, pkg.package.packageId),
      };
    }

    const hasSubscription = subscription?.isActive && subscription.packageId;
    const isCurrentPlan =
      subscription?.packageId === pkg.package.packageId &&
      subscription?.offeringId === pkg.offerId;

    if (hasSubscription) {
      // All CTAs go to management URL when subscribed
      return {
        label: isCurrentPlan
          ? loc('manage_subscription', 'Manage Subscription')
          : loc('change_subscription', 'Change Subscription'),
        onClick: openManagementUrl,
      };
    }

    return {
      label: loc('subscribe', 'Subscribe'),
      onClick: () => handlePurchase(pkg.package.packageId, pkg.offerId),
    };
  };

  if (isLoading) {
    return (
      <SubscriptionLayout title={title} className={className} variant='cta'>
        <Text color='muted'>
          {loc('loading_plans', 'Loading subscription plans...')}
        </Text>
      </SubscriptionLayout>
    );
  }

  // Cross-platform: show info instead of purchase UI
  if (!isPlatformMatch && backendSub.data) {
    return (
      <SubscriptionLayout title={title} className={className} variant='cta'>
        <CrossPlatformSubscriptionInfo
          backendSubscription={backendSub.data}
          managementUrl={subscription?.managementUrl}
          currentPlatform={currentPlatform}
        />
      </SubscriptionLayout>
    );
  }

  const displayError = purchaseError ?? (error ? error.message : null);

  // An active subscription is shown whenever one exists; it does not depend on
  // `isLoggedIn` (an anonymous IAP user has a userId and can hold one).
  const currentStatusConfig =
    subscription?.isActive && subscription.packageId
      ? {
          isActive: true as const,
          activeContent: {
            title: loc('active_subscription', 'Active Subscription'),
            fields: [
              ...(subscription.productId
                ? [
                    {
                      label: loc('plan', 'Plan'),
                      value: loc(
                        subscription.productId,
                        subscription.productId
                      ),
                    },
                  ]
                : []),
              ...(subscription.expirationDate
                ? [
                    {
                      label: loc('expires', 'Expires'),
                      value: subscription.expirationDate.toLocaleDateString(
                        undefined,
                        { dateStyle: 'long' }
                      ),
                    },
                  ]
                : []),
              ...(subscription.willRenew !== undefined
                ? [
                    {
                      label: loc('auto_renew', 'Auto-Renew'),
                      value: subscription.willRenew
                        ? loc('yes', 'Yes')
                        : loc('no', 'No'),
                    },
                  ]
                : []),
            ],
            ...(subscription.platform
              ? {
                  platform: {
                    label: loc(
                      'subscription_platform',
                      'Subscription Platform'
                    ),
                    value: subscription.platform,
                  },
                }
              : {}),
          },
        }
      : undefined;

  const currentPackages = activeDuration
    ? (packagesByDuration[activeDuration] ?? [])
    : [];

  return (
    <SubscriptionLayout
      title={title}
      className={className}
      variant='cta'
      error={displayError}
      currentStatus={currentStatusConfig}
      freeTileConfig={getFreeTileConfig()}
      aboveProducts={
        purchaseNotice || availableDurations.length > 1 ? (
          <>
            {purchaseNotice && (
              <Alert
                variant='info'
                description={purchaseNotice}
                className='mb-4'
              />
            )}
            {availableDurations.length > 1 && (
              <Row justify='center' className='mb-6'>
                <SegmentedControl
                  options={availableDurations.map(d => ({
                    value: d,
                    label: loc(d, d.charAt(0).toUpperCase() + d.slice(1)),
                  }))}
                  value={activeDuration ?? availableDurations[0]}
                  onChange={value =>
                    setSelectedDuration(value as SubscriptionPeriod)
                  }
                />
              </Row>
            )}
          </>
        ) : undefined
      }
    >
      {currentPackages.map(pkg => {
        const isCurrentPlan =
          subscription?.isActive &&
          subscription.packageId === pkg.package.packageId &&
          subscription.offeringId === pkg.offerId;
        const cta = getPaidTileCta(pkg);

        let features: string[] = [];
        if (getFeaturesByPackageId) {
          features = getFeaturesByPackageId(pkg.offerId, pkg.package.packageId);
        } else if (getFeaturesByEntitlement && pkg.package.entitlements?.[0]) {
          features = getFeaturesByEntitlement(pkg.package.entitlements[0]);
        } else if (featuresByPackage) {
          features = featuresByPackage[pkg.package.packageId] ?? [];
        }

        return (
          <SubscriptionTile
            key={`${pkg.offerId}-${pkg.package.packageId}`}
            id={pkg.package.packageId}
            title={pkg.package.name}
            price={pkg.package.product?.priceString ?? '$0'}
            periodLabel={
              pkg.package.product ? `/${pkg.package.product.period}` : undefined
            }
            features={features}
            isSelected={isInitialPackage({
              offerId: pkg.offerId,
              packageId: pkg.package.packageId,
            })}
            onSelect={() => {}}
            isCurrentPlan={!!isCurrentPlan}
            ctaButton={cta}
            disabled={isPurchasing}
          />
        );
      })}
    </SubscriptionLayout>
  );
}
