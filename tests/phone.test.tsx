/**
 * On a phone, as React Native on iOS resolves it: `UI_PLATFORM` is 'ios'. The
 * components are the web ones (jsdom); what is checked is the page's own
 * choices, which are the same code on every platform: the store is the
 * current platform, a subscription bought on the web is shown as bought
 * elsewhere, management goes through `openUrl` (Linking on React Native), and
 * the adapter bills through the store. The React Native components are tested
 * in `@sudobility/components-rn`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  openUrl: vi.fn((_url: string) => Promise.resolve()),
  useAllOfferings: vi.fn(),
  useOfferingPackages: vi.fn(),
  useUserSubscription: vi.fn(),
  useBackendSubscription: vi.fn(),
  purchase: vi.fn(),
}));

vi.mock('@sudobility/ui', () => ({ UI_PLATFORM: 'ios' }));
// The adapter's store comes from @sudobility/payments' platform file: the
// one Metro picks on iOS (see tests/payments-platform.ts).
vi.mock(
  '../node_modules/@sudobility/payments/dist/store.js',
  () => import('../node_modules/@sudobility/payments/dist/store.ios.js')
);

vi.mock('@sudobility/ui/components', async importOriginal => ({
  ...(await importOriginal<object>()),
  openUrl: (url: string) => mocks.openUrl(url),
}));

vi.mock('@sudobility/subscription_lib', () => ({
  useAllOfferings: () => mocks.useAllOfferings(),
  useOfferingPackages: () => mocks.useOfferingPackages(),
  useUserSubscription: () => mocks.useUserSubscription(),
  useBackendSubscription: (...args: unknown[]) =>
    mocks.useBackendSubscription(...args),
  useIsUserSubscribable: () => true,
  // An app on the store that lets an anonymous user subscribe.
  isSubscriptionNativeIap: () => true,
  getSubscriptionInstance: () => ({ purchase: mocks.purchase }),
  refreshSubscription: () => Promise.resolve(),
  periodToMonths: (period: string) => ({ monthly: 1, yearly: 12 })[period] ?? 1,
}));

// The real SubscriptionLayout, SegmentedControl and FadeInUp (web).

import { SubscriptionPlatform } from '@sudobility/types';
import {
  SubscriptionByOfferPage,
  createSubscriptionAdapter,
  getCurrentSubscriptionPlatform,
} from '../src';

const basicMonthly = {
  packageId: 'basic_monthly',
  name: 'Basic Monthly',
  product: {
    productId: 'basic_monthly',
    name: 'Basic Monthly',
    price: 4.99,
    priceString: '$4.99',
    currency: 'USD',
    period: 'monthly' as const,
    periodDuration: 'P1M',
  },
  entitlements: ['basic'],
};
const offerings = [
  { offerId: 'basic', metadata: {}, packages: [basicMonthly] },
];

const backend = {
  networkClient: { get: vi.fn() } as any,
  baseUrl: 'https://api.example.com',
  token: 'guest-token',
  userId: 'anon-1',
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useAllOfferings.mockReturnValue({
    offerings,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  });
  mocks.useOfferingPackages.mockReturnValue({
    packages: [basicMonthly],
    isLoading: false,
    error: null,
  });
  mocks.useUserSubscription.mockReturnValue({
    subscription: null,
    isLoading: false,
    error: null,
  });
  mocks.useBackendSubscription.mockReturnValue({
    data: undefined,
    isLoading: false,
    error: null,
  });
});

afterEach(cleanup);

describe('on an iPhone', () => {
  it('is on the iOS store', () => {
    expect(getCurrentSubscriptionPlatform()).toBe(SubscriptionPlatform.iOS);
    // The store account is the buyer: anonymous purchases, unless the app
    // asks for a sign-in.
    expect(createSubscriptionAdapter().usesNativeIap).toBe(true);
    expect(
      createSubscriptionAdapter({ usesNativeIap: false }).usesNativeIap
    ).toBe(false);
  });

  it('lets a guest buy from the offering list', async () => {
    mocks.purchase.mockResolvedValue(undefined);
    render(
      <SubscriptionByOfferPage
        onNavigateToLogin={() => {}}
        initialOfferId='basic'
        {...backend}
      />
    );

    // The guest's own purchase is asked for with the native-IAP admission.
    expect(mocks.useBackendSubscription.mock.lastCall?.[4]).toMatchObject({
      enabled: true,
      nativeIap: true,
    });

    fireEvent.click(screen.getByRole('button', { name: '$4.99 · Subscribe' }));
    expect(mocks.purchase).toHaveBeenCalledWith({
      packageId: 'basic_monthly',
      offeringId: 'basic',
      customerEmail: undefined,
    });
  });

  it('shows a web purchase as bought elsewhere, managed through openUrl', () => {
    mocks.useUserSubscription.mockReturnValue({
      subscription: {
        isActive: true,
        packageId: 'basic_monthly',
        offeringId: 'basic',
        managementUrl: 'https://billing.example.com/manage',
      },
      isLoading: false,
      error: null,
    });
    mocks.useBackendSubscription.mockReturnValue({
      data: { platform: 'web', entitlements: ['basic'] },
      isLoading: false,
      error: null,
    });

    render(
      <SubscriptionByOfferPage onNavigateToLogin={() => {}} {...backend} />
    );

    expect(screen.getByText('Subscription Active')).toBeTruthy();
    expect(screen.getByText(/purchased on Web/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Subscribe/ })).toBeNull();

    fireEvent.click(
      screen.getByRole('button', { name: 'Manage Subscription' })
    );
    expect(mocks.openUrl).toHaveBeenCalledWith(
      'https://billing.example.com/manage'
    );
  });

  it('treats its own store purchase as this platform', () => {
    mocks.useBackendSubscription.mockReturnValue({
      data: { platform: 'ios', entitlements: ['basic'] },
      isLoading: false,
      error: null,
    });

    render(
      <SubscriptionByOfferPage
        onNavigateToLogin={() => {}}
        initialOfferId='basic'
        {...backend}
      />
    );

    expect(screen.queryByText('Subscription Active')).toBeNull();
    expect(screen.getByText('Monthly')).toBeTruthy();
  });
});
