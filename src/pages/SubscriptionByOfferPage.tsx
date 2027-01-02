/**
 * SubscriptionByOfferPage
 *
 * Organizes packages by offering: a SegmentedControl switches between
 * offerings (with a 'Free' option). One source for web and React Native,
 * built from `@sudobility/ui`.
 *
 * - Free tab: shows a free-tier tile
 * - Paid offering tabs: shows an offering description area (via callback),
 *   followed by a list of duration options with savings and price CTAs.
 */

import { useState, useEffect, type ReactNode } from 'react';
import {
  Alert,
  Button,
  Column,
  FadeInUp,
  Row,
  Text,
  cn,
  openUrl,
} from '@sudobility/ui/components';
import type {
  SubscriptionPlatform,
  SubscriptionPeriod,
  NetworkClient,
} from '@sudobility/types';
import {
  useAllOfferings,
  useOfferingPackages,
  useUserSubscription,
  useBackendSubscription,
  useIsUserSubscribable,
  isSubscriptionNativeIap,
  getSubscriptionInstance,
  refreshSubscription,
  periodToMonths,
} from '@sudobility/subscription_lib';
import type { SubscriptionPackage } from '@sudobility/subscription_lib';
import {
  SubscriptionLayout,
  SegmentedControl,
  type FreeTileConfig,
} from '@sudobility/ui/components/subscription';
import { CrossPlatformSubscriptionInfo } from '../components/CrossPlatformSubscriptionInfo';
import { purchaseFeedback } from '../adapters/checkout-elsewhere';
import { getCurrentSubscriptionPlatform } from './currentPlatform';

export interface SubscriptionByOfferPageProps {
  /** Callback when user needs to navigate to login. offerId and packageId are passed when a specific package CTA is clicked. */
  onNavigateToLogin: (offerId?: string, packageId?: string) => void;
  /** User ID for subscription lookup */
  userId?: string;
  /** User email for subscription operations */
  userEmail?: string;
  /** Features list for each package, keyed by packageId */
  featuresByPackage?: Record<string, string[]>;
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
   * Translation function for localizing offer names, period labels, etc.
   * Keys passed: offer identifiers (e.g. "basic", "premium"), "free",
   * period names (e.g. "monthly", "yearly").
   * Falls back to the fallback string if not provided.
   */
  t?: (key: string, fallback: string) => string;
  /**
   * Render content describing what an offering includes.
   * Called with the offering identifier (e.g. "basic", "premium").
   */
  renderOfferingContent?: (offerId: string) => ReactNode;
  /**
   * If set, automatically select the specified offering on mount.
   * Must match an offering identifier from RevenueCat.
   */
  initialOfferId?: string;
  /**
   * If set, the row of this package is outlined in the offering that is
   * open (the web checkout route: `useCheckoutRequest`; pass the request's
   * offering as `initialOfferId`). Nothing is bought until the buyer
   * presses its button.
   */
  initialPackageId?: string;
}

/**
 * What `renderOfferingContent` returned. A bare string (or number) is put in
 * a `Text`: React Native renders text only inside one.
 */
function OfferingContent({ children }: { children: ReactNode }) {
  if (typeof children === 'string' || typeof children === 'number') {
    return <Text>{children}</Text>;
  }
  return <>{children}</>;
}

/** Capitalize first letter fallback */
function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Period display names used as fallbacks */
const PERIOD_LABELS: Record<SubscriptionPeriod, string> = {
  weekly: 'Weekly',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  yearly: 'Yearly',
  lifetime: 'Lifetime',
};

/**
 * Calculate savings percentage of a package relative to a base (shortest)
 * package. Compares the monthly cost of each.
 */
function calcSavingsPercent(
  basePkg: SubscriptionPackage,
  pkg: SubscriptionPackage
): number | null {
  if (!basePkg.product || !pkg.product) return null;

  const baseMonths = periodToMonths(basePkg.product.period);
  const pkgMonths = periodToMonths(pkg.product.period);

  if (baseMonths <= 0 || pkgMonths <= 0) return null;
  if (baseMonths === Infinity || pkgMonths === Infinity) return null;
  if (baseMonths === pkgMonths) return null;

  const baseMonthlyCost = basePkg.product.price / baseMonths;
  const pkgMonthlyCost = pkg.product.price / pkgMonths;

  if (baseMonthlyCost <= 0) return null;

  const savings = Math.round(
    ((baseMonthlyCost - pkgMonthlyCost) / baseMonthlyCost) * 100
  );
  return savings > 0 ? savings : null;
}

export function SubscriptionByOfferPage({
  onNavigateToLogin,
  userId,
  userEmail,
  featuresByPackage: _featuresByPackage,
  freeFeatures,
  title = 'Choose Your Plan',
  className,
  currentPlatform = getCurrentSubscriptionPlatform(),
  networkClient,
  baseUrl,
  token,
  testMode,
  t: translate,
  renderOfferingContent,
  initialOfferId,
  initialPackageId,
}: SubscriptionByOfferPageProps) {
  const loc = (key: string, fallback: string) =>
    translate ? translate(key, fallback) : fallback;

  // Whether this user can start a subscription purchase — the single source of
  // truth (subscription_lib), derived from the userId and whether the adapter
  // bills through native IAP. All subscription options gate on this.
  const isUserSubscribable = useIsUserSubscribable();

  const {
    offerings,
    isLoading: isLoadingOfferings,
    error: offeringsError,
    refetch: refetchOfferings,
  } = useAllOfferings();

  const {
    subscription,
    isLoading: isLoadingSubscription,
    error: subscriptionError,
  } = useUserSubscription({ userId, userEmail });

  // Ordering fix for store billing (web billing loads offerings anonymously,
  // so there the first load already has them): the store adapter returns no
  // offerings until an app-user id is set, and `useAllOfferings` can fire
  // before `useUserSubscription` has set it. Once the subscription load
  // settles (the user is now set in the adapter), refetch offerings if they
  // came back empty.
  useEffect(() => {
    if (!isLoadingSubscription && offerings.length === 0 && !offeringsError) {
      refetchOfferings();
    }
  }, [
    isLoadingSubscription,
    offerings.length,
    offeringsError,
    refetchOfferings,
  ]);

  // Backend subscription for platform detection. Only fetch when the user can
  // actually own a subscription (`isUserSubscribable`): that is any real
  // account, plus an anonymous guest on native IAP — never an anonymous guest
  // on web billing, whom the backend rejects. On native IAP the guest's token
  // is admitted by passing `nativeIap`, so a guest's own purchase is returned.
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

  const [selectedSegment, setSelectedSegment] = useState<string>(
    initialOfferId ?? 'free'
  );

  // Sync selectedSegment when initialOfferId changes (e.g. switching techniques)
  useEffect(() => {
    if (initialOfferId) {
      setSelectedSegment(initialOfferId);
    }
  }, [initialOfferId]);

  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [purchaseNotice, setPurchaseNotice] = useState<string | null>(null);
  const [isPurchasing, setIsPurchasing] = useState(false);

  // Always call useOfferingPackages (hooks can't be conditional).
  // Pass `offerings` to avoid a stale duplicate useAllOfferings instance.
  const fallbackOfferId = offerings[0]?.offerId ?? '';
  const activeOfferId =
    selectedSegment !== 'free' ? selectedSegment : fallbackOfferId;
  const {
    packages,
    isLoading: isLoadingPackages,
    error: packagesError,
  } = useOfferingPackages(activeOfferId, offerings);

  const isLoading =
    isLoadingOfferings || isLoadingSubscription || isLoadingPackages;
  const error = offeringsError || subscriptionError || packagesError;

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

  // Build segment options: Free + each offering (localized labels)
  const segmentOptions = [
    { value: 'free', label: loc('free', 'Free') },
    ...offerings.map(o => ({
      value: o.offerId,
      label: loc(o.offerId, capitalize(o.offerId)),
    })),
  ];

  // Shortest-duration package is the base for savings comparison
  const basePkg = packages[0] ?? null;

  const getFreeTileConfig = (): FreeTileConfig | undefined => {
    // When the user cannot subscribe yet (web billing and not signed in), the
    // free tile invites them to sign in. On IAP a user with a userId can
    // subscribe, so this is skipped and they are already on the free plan
    // (handled below).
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

    // Has a subscription - no special free tile CTA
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

  const getCtaLabel = (pkg: SubscriptionPackage): string => {
    // Can't subscribe yet (web billing and not signed in): invite sign-in.
    if (!isUserSubscribable) {
      return loc('login_to_continue', 'Log in to Continue');
    }
    const hasSubscription = subscription?.isActive && subscription.packageId;
    if (hasSubscription) {
      const isCurrentPlan =
        subscription?.packageId === pkg.packageId &&
        subscription?.offeringId === selectedSegment;
      return isCurrentPlan
        ? loc('manage_subscription', 'Manage Subscription')
        : loc('change_subscription', 'Change Subscription');
    }
    return loc('subscribe', 'Subscribe');
  };

  const getCtaAction = (pkg: SubscriptionPackage, offerId: string) => {
    // Can't subscribe yet (web billing and not signed in): route to sign-in.
    // On IAP a user with a userId subscribes directly via handlePurchase.
    if (!isUserSubscribable) {
      return () => onNavigateToLogin(offerId, pkg.packageId);
    }
    const hasSubscription = subscription?.isActive && subscription.packageId;
    if (hasSubscription) {
      // All CTAs go to management URL when subscribed
      return openManagementUrl;
    }
    return () => handlePurchase(pkg.packageId, offerId);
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

  // An active subscription is shown whenever one exists. It does not depend on
  // `isLoggedIn`: on IAP platforms an anonymous (not "logged in") user still has
  // a userId and can hold an active subscription, which must be reflected here.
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

  const isFreeSelected = selectedSegment === 'free';

  return (
    <SubscriptionLayout
      title={title}
      className={className}
      variant='cta'
      error={displayError}
      currentStatus={currentStatusConfig}
      freeTileConfig={isFreeSelected ? getFreeTileConfig() : undefined}
      aboveProducts={
        purchaseNotice || segmentOptions.length > 1 ? (
          <>
            {purchaseNotice && (
              <Alert
                variant='info'
                description={purchaseNotice}
                className='mb-4'
              />
            )}
            {segmentOptions.length > 1 && (
              <Row justify='center' className='mb-6'>
                <SegmentedControl
                  options={segmentOptions}
                  value={selectedSegment}
                  onChange={setSelectedSegment}
                />
              </Row>
            )}
          </>
        ) : undefined
      }
    >
      {/* Offering content + duration list for paid offerings. Keyed by
          the offering, so switching offerings fades the new one in. */}
      {!isFreeSelected && (
        <FadeInUp key={selectedSegment} className='col-span-full'>
          <Column spacing='lg'>
            {/* Offering description area */}
            {renderOfferingContent && (
              <Column
                spacing='none'
                className='rounded-xl border border-border bg-card p-5'
              >
                <OfferingContent>
                  {renderOfferingContent(selectedSegment)}
                </OfferingContent>
              </Column>
            )}

            {/* Duration options list */}
            <Column spacing='md'>
              {packages.map(pkg => {
                const period = pkg.product?.period;
                const periodLabel = period
                  ? loc(period, PERIOD_LABELS[period] ?? capitalize(period))
                  : pkg.name;
                const isCurrentPlan =
                  subscription?.isActive &&
                  subscription.packageId === pkg.packageId &&
                  subscription.offeringId === selectedSegment;
                const isInitialPackage =
                  initialPackageId !== undefined &&
                  pkg.packageId === initialPackageId &&
                  (initialOfferId === undefined ||
                    initialOfferId === selectedSegment);
                const savings =
                  basePkg && pkg.packageId !== basePkg.packageId
                    ? calcSavingsPercent(basePkg, pkg)
                    : null;
                const ctaLabel = getCtaLabel(pkg);
                const ctaAction = getCtaAction(pkg, selectedSegment);
                const priceStr = pkg.product?.priceString ?? '$0';

                return (
                  <Row
                    key={pkg.packageId}
                    align='center'
                    justify='between'
                    className={cn(
                      'rounded-xl p-4',
                      isCurrentPlan
                        ? 'border-2 border-primary bg-primary/10'
                        : isInitialPackage
                          ? 'border-2 border-primary bg-card'
                          : 'border border-border bg-card'
                    )}
                  >
                    {/* Left: duration title + savings subtitle */}
                    <Column spacing='none' className='min-w-0 flex-1'>
                      <Text weight='semibold'>{periodLabel}</Text>
                      {savings !== null ? (
                        <Text size='sm' weight='medium' color='success'>
                          {loc('save_percent', `Save ${savings}%`).replace(
                            '{{percent}}',
                            String(savings)
                          )}
                        </Text>
                      ) : isCurrentPlan ? (
                        <Text size='sm' weight='medium' color='primary'>
                          {loc('current_plan', 'Current Plan')}
                        </Text>
                      ) : null}
                    </Column>

                    {/* Right: price CTA button */}
                    <Button
                      variant='primary'
                      size='sm'
                      className='ml-4 shrink-0'
                      disabled={isPurchasing}
                      onClick={ctaAction}
                    >
                      {`${priceStr} · ${ctaLabel}`}
                    </Button>
                  </Row>
                );
              })}
            </Column>
          </Column>
        </FadeInUp>
      )}
    </SubscriptionLayout>
  );
}
