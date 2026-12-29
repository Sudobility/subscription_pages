/**
 * The RevenueCat adapter: which backend it picks on each platform, the web
 * checkout (with `@revenuecat/purchases-js` stubbed), and the store backend as
 * far as it runs without the native SDK (what it reports before a user is
 * set, and that it degrades to a warning rather than a crash).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
    const { defaultRevenueCatStore } = await load();
    expect(defaultRevenueCatStore()).toBe(store);
  });

  it('lets the app choose web billing on a store platform', async () => {
    platform.os = 'macos';
    const a = await load();
    a.configureRevenueCatAdapter('rcb_key', { store: 'web' });
    const adapter = a.createRevenueCatAdapter();

    await adapter.getOfferings();

    // Web billing loads the catalog without a user; the store would not.
    expect(sdk.configure).toHaveBeenCalledWith({
      apiKey: 'rcb_key',
      appUserId: '$RCAnonymousID:pricing_viewer',
    });
  });
});

describe('web checkout', () => {
  it('loads the catalog anonymously and converts it', async () => {
    const a = await load();
    a.configureRevenueCatAdapter('rcb_key');
    const adapter = a.createRevenueCatAdapter();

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
    a.configureRevenueCatAdapter('rcb_key');

    await a.setRevenueCatUser('user-1', 'ada@example.com');
    expect(sdk.configure).toHaveBeenLastCalledWith({
      apiKey: 'rcb_key',
      appUserId: 'user-1',
    });
    expect(sdk.instance.setAttributes).toHaveBeenCalledWith({
      email: 'ada@example.com',
    });
    expect(a.hasRevenueCatUser()).toBe(true);

    await a.clearRevenueCatUser();
    expect(sdk.instance.close).toHaveBeenCalled();
    expect(a.hasRevenueCatUser()).toBe(false);
  });

  it('reports no customer before a user is set', async () => {
    const a = await load();
    a.configureRevenueCatAdapter('rcb_key');
    await expect(
      a.createRevenueCatAdapter().getCustomerInfo()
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

  it('says anonymous users can subscribe only when the app says native IAP', async () => {
    const a = await load();
    expect(a.createRevenueCatAdapter().usesNativeIap).toBe(false);
    expect(a.createRevenueCatAdapter({}).usesNativeIap).toBe(false);
    expect(
      a.createRevenueCatAdapter({ usesNativeIap: true }).usesNativeIap
    ).toBe(true);
  });

  it('reports nothing before a user is set', async () => {
    const a = await load();
    const adapter = a.createRevenueCatAdapter();
    const empty = { activeSubscriptions: [], entitlements: { active: {} } };

    expect(a.hasRevenueCatUser()).toBe(false);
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
        .createRevenueCatAdapter()
        .purchase({ packageId: 'pro_monthly', offeringId: 'default' })
    ).rejects.toThrow();
  });

  it('warns instead of throwing when RevenueCat is not configured', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const a = await load();

    await expect(a.setRevenueCatUser('user-1')).resolves.toBeUndefined();

    expect(warn).toHaveBeenCalledWith(
      '[subscription] RevenueCat RN not configured'
    );
    expect(a.hasRevenueCatUser()).toBe(false);
  });
});

describe('the subscription_pages_rn names (deprecated)', () => {
  it('always bill through the store, even on the web', async () => {
    const a = await load();
    a.configureRevenueCatRNAdapter('appl_key');
    const adapter = a.createRevenueCatRNAdapter({ usesNativeIap: true });

    expect(adapter.usesNativeIap).toBe(true);
    await expect(adapter.getOfferings()).resolves.toEqual({
      all: {},
      current: null,
    });
    expect(sdk.configure).not.toHaveBeenCalled();
    expect(typeof a.setRevenueCatRNUser).toBe('function');
    expect(typeof a.clearRevenueCatRNUser).toBe('function');
    expect(a.hasRevenueCatRNUser()).toBe(false);
  });
});
