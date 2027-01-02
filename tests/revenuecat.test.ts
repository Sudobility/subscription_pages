/**
 * The RevenueCat adapter: which backend it picks on each platform, the web
 * checkout (with `@revenuecat/purchases-js` stubbed), and the store backend as
 * far as it runs without the native SDK (what it reports before a user is
 * set, and that it degrades to a warning rather than a crash).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { usePaymentsPlatform } from './payments-platform';

const platform = vi.hoisted(() => ({ os: 'web' }));
vi.mock('@sudobility/ui', () => ({
  get UI_PLATFORM() {
    return platform.os;
  },
}));

const sdk = vi.hoisted(() => {
  const instance = {
    getOfferings: vi.fn(async () => ({
      all: {
        default: {
          identifier: 'default',
          metadata: null,
          availablePackages: [
            {
              identifier: '$rc_monthly',
              packageType: 'MONTHLY',
              rcBillingProduct: {
                identifier: 'pro_monthly',
                title: 'Pro',
                description: null,
                currentPrice: {
                  amountMicros: 9_990_000,
                  formattedPrice: '$9.99',
                  currency: 'USD',
                },
                normalPeriodDuration: 'P1M',
                defaultSubscriptionOption: null,
              },
            },
          ],
        },
      },
      current: null,
    })),
    getCustomerInfo: vi.fn(),
    setAttributes: vi.fn(async () => undefined),
    purchase: vi.fn(),
    close: vi.fn(),
  };
  return { instance, configure: vi.fn(() => instance) };
});
vi.mock('@revenuecat/purchases-js', () => ({
  Purchases: { configure: sdk.configure },
}));

/** A fresh copy of the adapter module (its user and key are module state). */
async function load() {
  vi.resetModules();
  // The store is chosen by @sudobility/payments' platform file.
  usePaymentsPlatform(platform.os);
  return import('../src/adapters');
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  platform.os = 'web';
  vi.restoreAllMocks();
});

describe('choosing how to bill', () => {
  it.each([
    ['web', 'web'],
    ['windows', 'web'],
    ['ios', 'store'],
    ['android', 'store'],
    ['macos', 'store'],
  ])('bills on %s through %s', async (os, store) => {
    platform.os = os;
    const { createSubscriptionAdapter } = await load();
    // Where the store account is the buyer, an anonymous user can subscribe.
    expect(createSubscriptionAdapter().usesNativeIap).toBe(store === 'store');
  });
});

describe('web checkout', () => {
  it('loads the catalog anonymously and converts it', async () => {
    const a = await load();
    a.configureSubscriptionPayments({ keys: { web: 'rcb_key' } });
    const adapter = a.createSubscriptionAdapter();

    expect(adapter.usesNativeIap).toBe(false);
    const offerings = await adapter.getOfferings();

    expect(offerings.all.default.availablePackages[0]).toMatchObject({
      identifier: '$rc_monthly',
      product: {
        identifier: 'pro_monthly',
        price: 9.99,
        priceString: '$9.99',
        currencyCode: 'USD',
        normalPeriodDuration: 'P1M',
      },
    });
  });

  it('makes the signed-in user the app user, and forgets them', async () => {
    const a = await load();
    a.configureSubscriptionPayments({ keys: { web: 'rcb_key' } });

    await a.setSubscriptionUser('user-1', 'ada@example.com');
    expect(sdk.configure).toHaveBeenLastCalledWith({
      apiKey: 'rcb_key',
      appUserId: 'user-1',
    });
    expect(sdk.instance.setAttributes).toHaveBeenCalledWith({
      email: 'ada@example.com',
    });
    expect(a.hasSubscriptionUser()).toBe(true);

    await a.clearSubscriptionUser();
    expect(sdk.instance.close).toHaveBeenCalled();
    expect(a.hasSubscriptionUser()).toBe(false);
  });

  it('reports no customer before a user is set', async () => {
    const a = await load();
    a.configureSubscriptionPayments({ keys: { web: 'rcb_key' } });
    await expect(
      a.createSubscriptionAdapter().getCustomerInfo()
    ).resolves.toEqual({
      activeSubscriptions: [],
      entitlements: { active: {} },
    });
    expect(sdk.instance.getCustomerInfo).not.toHaveBeenCalled();
  });
});

describe('store purchase', () => {
  beforeEach(() => {
    platform.os = 'ios';
  });

  it('says anonymous users can subscribe unless the app says otherwise', async () => {
    const a = await load();
    expect(a.createSubscriptionAdapter().usesNativeIap).toBe(true);
    expect(a.createSubscriptionAdapter({}).usesNativeIap).toBe(true);
    expect(
      a.createSubscriptionAdapter({ usesNativeIap: true }).usesNativeIap
    ).toBe(true);
    expect(
      a.createSubscriptionAdapter({ usesNativeIap: false }).usesNativeIap
    ).toBe(false);
  });

  it('reports nothing before a user is set', async () => {
    const a = await load();
    const adapter = a.createSubscriptionAdapter();
    const empty = { activeSubscriptions: [], entitlements: { active: {} } };

    expect(a.hasSubscriptionUser()).toBe(false);
    await expect(adapter.getOfferings()).resolves.toEqual({
      all: {},
      current: null,
    });
    await expect(adapter.getCustomerInfo()).resolves.toEqual(empty);
    await expect(adapter.restorePurchases!()).resolves.toEqual(empty);
    // Never the web SDK.
    expect(sdk.configure).not.toHaveBeenCalled();
  });

  it('refuses a purchase before a user is set', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const a = await load();

    await expect(
      a
        .createSubscriptionAdapter()
        .purchase({ packageId: 'pro_monthly', offeringId: 'default' })
    ).rejects.toThrow();
  });

  it('warns instead of throwing when RevenueCat is not configured', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const a = await load();

    await expect(a.setSubscriptionUser('user-1')).resolves.toBeUndefined();

    expect(warn).toHaveBeenCalledWith(
      '[subscription] RevenueCat RN not configured'
    );
    expect(a.hasSubscriptionUser()).toBe(false);
  });
});
