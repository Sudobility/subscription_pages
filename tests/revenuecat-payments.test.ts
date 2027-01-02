/**
 * The adapter over the real `@sudobility/payments`, with only the two SDK
 * modules stubbed: what the former backends (`revenuecat-store.ts`,
 * `revenuecat-web.ts`) did that the library would do differently by
 * default, held here so it stays as it was (`@sudobility/payments`
 * `docs/mapping.md`, "Differences").
 */
import Module from 'node:module';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { reactNative, usePaymentsPlatform } from './payments-platform';

const lib = vi.hoisted(() => ({
  refreshSubscription: vi.fn(async () => undefined),
}));
vi.mock('@sudobility/subscription_lib', () => lib);

// --- the store SDK, answered through Node's loader (a bare `require`) -----

const monthly = {
  identifier: '$rc_monthly',
  packageType: 'MONTHLY',
  product: {
    identifier: 'pro_monthly',
    title: 'Pro',
    description: '',
    price: 9.99,
    priceString: '$9.99',
    currencyCode: 'USD',
    subscriptionPeriod: 'P1M',
    defaultOption: {
      id: 'base',
      freePhase: { billingPeriod: { iso8601: 'P7D' }, billingCycleCount: 1 },
      introPhase: null,
    },
    subscriptionOptions: [
      { id: 'base', freePhase: null, introPhase: null },
      { id: 'promo', freePhase: null, introPhase: null },
    ],
  },
};
const yearly = {
  identifier: '$rc_annual',
  packageType: 'ANNUAL',
  product: {
    identifier: 'pro_yearly',
    title: 'Pro yearly',
    description: 'A year',
    price: 99,
    priceString: '$99.00',
    currencyCode: 'USD',
    subscriptionPeriod: 'P1Y',
    defaultOption: null,
  },
};
const storeCustomer = {
  activeSubscriptions: ['pro_monthly'],
  managementURL: 'https://apps.apple.com/account/subscriptions',
  entitlements: {
    active: {
      pro: {
        identifier: 'pro',
        productIdentifier: 'pro_monthly',
        expirationDate: '2027-02-01T00:00:00Z',
        willRenew: true,
        store: 'APP_STORE',
        isSandbox: true,
      },
    },
  },
};

function createStoreSdk() {
  return {
    configure: vi.fn(),
    logIn: vi.fn(async (_id: string) => ({})),
    logOut: vi.fn(async () => ({})),
    setEmail: vi.fn(async (_email: string) => undefined),
    setAttributes: vi.fn(async (_attributes: unknown) => undefined),
    getOfferings: vi.fn(async () => ({
      all: {
        default: {
          identifier: 'default',
          metadata: { tier: 'pro' },
          availablePackages: [monthly],
        },
        yearly: {
          identifier: 'yearly',
          metadata: null,
          availablePackages: [yearly],
        },
      },
      current: null,
    })),
    getCustomerInfo: vi.fn(async () => storeCustomer),
    restorePurchases: vi.fn(async () => storeCustomer),
    purchasePackage: vi.fn(async (_pkg: unknown) => ({
      customerInfo: storeCustomer,
    })),
  };
}

let storeSdk: ReturnType<typeof createStoreSdk> | undefined;
const loader = Module as unknown as {
  _load: (request: string, ...rest: unknown[]) => unknown;
};
const realLoad = loader._load;

beforeAll(() => {
  loader._load = function (this: unknown, request: string, ...rest: unknown[]) {
    if (request === 'react-native-purchases') {
      if (!storeSdk) {
        throw new Error("Cannot find module 'react-native-purchases'");
      }
      return { __esModule: true, default: storeSdk };
    }
    return realLoad.call(this, request, ...rest);
  };
});
afterAll(() => {
  loader._load = realLoad;
});

// --- the web SDK ----------------------------------------------------------

const web = vi.hoisted(() => {
  class PurchasesError extends Error {
    constructor(
      readonly errorCode: number,
      message: string
    ) {
      super(message);
    }
  }
  const webCustomer = {
    activeSubscriptions: new Set(['pro_monthly']),
    managementURL: 'https://billing.example/manage',
    entitlements: {
      active: {
        pro: {
          identifier: 'pro',
          productIdentifier: 'pro_monthly',
          expirationDate: new Date('2027-02-01T00:00:00Z'),
          willRenew: true,
          store: 'rc_billing',
        },
      },
    },
  };
  const product = {
    identifier: 'pro_monthly',
    title: 'Pro',
    description: null,
    currentPrice: {
      amountMicros: 9_990_000,
      formattedPrice: '$9.99',
      currency: 'USD',
    },
    normalPeriodDuration: 'P1M',
    defaultSubscriptionOption: {
      id: 'base',
      trial: { periodDuration: 'P7D', price: null, cycleCount: 1 },
      introPrice: null,
    },
    subscriptionOptions: {
      promo: { id: 'promo', trial: null, introPrice: null },
    },
  };
  const pkg = {
    identifier: '$rc_monthly',
    packageType: '$rc_monthly',
    rcBillingProduct: product,
  };
  const instance = {
    getOfferings: vi.fn(async (_params?: unknown) => ({
      all: {
        default: {
          identifier: 'default',
          metadata: null,
          availablePackages: [pkg],
        },
      },
      current: null,
    })),
    getCustomerInfo: vi.fn(async () => webCustomer),
    setAttributes: vi.fn(async () => undefined),
    purchase: vi.fn(async (_params: unknown) => ({
      customerInfo: webCustomer,
    })),
    close: vi.fn(),
  };
  return {
    PurchasesError,
    pkg,
    instance,
    configure: vi.fn((_config: unknown) => instance),
    generate: vi.fn(() => '$RCAnonymousID:generated'),
  };
});
vi.mock('@revenuecat/purchases-js', () => ({
  Purchases: {
    configure: web.configure,
    generateRevenueCatAnonymousAppUserId: web.generate,
  },
  PurchasesError: web.PurchasesError,
  ErrorCode: { UserCancelledError: 1 },
}));

async function load(os: string) {
  vi.resetModules();
  usePaymentsPlatform(os);
  return import('../src/adapters/revenuecat');
}

beforeEach(() => {
  vi.clearAllMocks();
  storeSdk = createStoreSdk();
});
afterEach(() => {
  vi.restoreAllMocks();
  usePaymentsPlatform('web');
});

const buy = { packageId: '$rc_monthly', offeringId: 'default' };

describe.each(['ios', 'android', 'macos'])('the store on %s', os => {
  async function signedIn() {
    const a = await load(os);
    a.configureSubscriptionPayments({ keys: { [os]: 'store_key' } });
    const adapter = a.createSubscriptionAdapter({ usesNativeIap: true });
    await adapter.setUserId!('user-1', 'ada@example.com');
    return { a, adapter, sdk: storeSdk! };
  }

  it('does not touch the SDK before a user is set (no anonymous customer)', async () => {
    const a = await load(os);
    a.configureSubscriptionPayments({ keys: { [os]: 'store_key' } });
    const adapter = a.createSubscriptionAdapter();

    await adapter.getOfferings();
    await adapter.getCustomerInfo();
    await adapter.restorePurchases!();

    expect(storeSdk!.configure).not.toHaveBeenCalled();
    expect(storeSdk!.getOfferings).not.toHaveBeenCalled();
  });

  it('configures the SDK as the first user and records the email with setEmail', async () => {
    const { a, sdk } = await signedIn();

    expect(sdk.configure).toHaveBeenCalledTimes(1);
    expect(sdk.configure).toHaveBeenCalledWith({
      apiKey: 'store_key',
      appUserID: 'user-1',
    });
    expect(sdk.logIn).not.toHaveBeenCalled();
    expect(sdk.setEmail).toHaveBeenCalledWith('ada@example.com');
    expect(sdk.setAttributes).not.toHaveBeenCalled();
    expect(a.hasSubscriptionUser()).toBe(true);
  });

  it('switches users with logOut then logIn, whatever logOut says', async () => {
    const { a, sdk } = await signedIn();
    sdk.logOut.mockRejectedValueOnce(new Error('already anonymous'));

    await a.setSubscriptionUser('user-2');

    expect(sdk.configure).toHaveBeenCalledTimes(1);
    expect(sdk.logOut).toHaveBeenCalledTimes(1);
    expect(sdk.logIn).toHaveBeenCalledWith('user-2');
    expect(a.hasSubscriptionUser()).toBe(true);
  });

  it('logs and rethrows a login the SDK refused', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { a, sdk } = await signedIn();
    const refused = new Error('offline');
    sdk.logIn.mockRejectedValueOnce(refused);

    await expect(a.setSubscriptionUser('user-2')).rejects.toBe(refused);
    expect(error).toHaveBeenCalledWith(
      '[subscription] Failed to set RevenueCat user:',
      refused
    );
  });

  it('logs out on sign-out and reports nothing afterwards', async () => {
    const { a, adapter, sdk } = await signedIn();

    await adapter.setUserId!(undefined);

    expect(sdk.logOut).toHaveBeenCalledTimes(1);
    expect(a.hasSubscriptionUser()).toBe(false);
    await expect(adapter.getOfferings()).resolves.toEqual({
      all: {},
      current: null,
    });
  });

  it('converts the catalog, with the default option only', async () => {
    const { adapter } = await signedIn();

    await expect(adapter.getOfferings()).resolves.toEqual({
      all: {
        default: {
          identifier: 'default',
          metadata: { tier: 'pro' },
          availablePackages: [
            {
              identifier: '$rc_monthly',
              packageType: 'MONTHLY',
              product: {
                identifier: 'pro_monthly',
                title: 'Pro',
                description: null,
                price: 9.99,
                priceString: '$9.99',
                currencyCode: 'USD',
                normalPeriodDuration: 'P1M',
                subscriptionOptions: {
                  base: {
                    id: 'base',
                    trial: {
                      periodDuration: 'P7D',
                      price: 0,
                      priceString: '$0',
                      cycleCount: 1,
                    },
                    introPrice: null,
                  },
                },
              },
            },
          ],
        },
        yearly: {
          identifier: 'yearly',
          metadata: null,
          availablePackages: [
            {
              identifier: '$rc_annual',
              packageType: 'ANNUAL',
              product: {
                identifier: 'pro_yearly',
                title: 'Pro yearly',
                description: 'A year',
                price: 99,
                priceString: '$99.00',
                currencyCode: 'USD',
                normalPeriodDuration: 'P1Y',
                subscriptionOptions: undefined,
              },
            },
          ],
        },
      },
      current: null,
    });
  });

  it('logs a failed catalog read and reports nothing', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { adapter, sdk } = await signedIn();
    const failure = new Error('Network down');
    sdk.getOfferings.mockRejectedValueOnce(failure);

    await expect(adapter.getOfferings()).resolves.toEqual({
      all: {},
      current: null,
    });
    expect(error).toHaveBeenCalledWith(
      '[revenuecat-rn] Failed to get offerings:',
      failure
    );
  });

  it('reads the customer with the management URL; a purchase result has none', async () => {
    const { adapter } = await signedIn();
    const customer = {
      activeSubscriptions: ['pro_monthly'],
      entitlements: {
        active: {
          pro: {
            identifier: 'pro',
            productIdentifier: 'pro_monthly',
            expirationDate: '2027-02-01T00:00:00Z',
            willRenew: true,
            store: 'APP_STORE',
          },
        },
      },
    };

    await expect(adapter.getCustomerInfo()).resolves.toEqual({
      ...customer,
      managementUrl: 'https://apps.apple.com/account/subscriptions',
    });
    await expect(adapter.restorePurchases!()).resolves.toEqual({
      ...customer,
      managementUrl: 'https://apps.apple.com/account/subscriptions',
    });
    await expect(adapter.purchase(buy)).resolves.toEqual({
      customerInfo: customer,
    });
  });

  it('buys from the offering named, then from any other', async () => {
    const { adapter, sdk } = await signedIn();

    await adapter.purchase(buy);
    expect(sdk.purchasePackage).toHaveBeenLastCalledWith(monthly);

    // Named offering exists but lacks the package: every offering is searched.
    await adapter.purchase({ packageId: '$rc_annual', offeringId: 'default' });
    expect(sdk.purchasePackage).toHaveBeenLastCalledWith(yearly);

    await expect(
      adapter.purchase({ packageId: 'gone', offeringId: 'default' })
    ).rejects.toThrow('Package not found: gone');
  });

  it('rejects a cancelled or failed purchase with the SDK’s own error', async () => {
    const { adapter, sdk } = await signedIn();
    const cancelled = Object.assign(new Error('Purchase was cancelled.'), {
      userCancelled: true,
      code: '1',
    });
    sdk.purchasePackage.mockRejectedValueOnce(cancelled);
    await expect(adapter.purchase(buy)).rejects.toBe(cancelled);

    const failed = Object.assign(new Error('Payment pending'), { code: '20' });
    sdk.purchasePackage.mockRejectedValueOnce(failed);
    await expect(adapter.purchase(buy)).rejects.toBe(failed);

    const restoreFailed = new Error('Store unreachable');
    sdk.restorePurchases.mockRejectedValueOnce(restoreFailed);
    await expect(adapter.restorePurchases!()).rejects.toBe(restoreFailed);
  });

  it('refuses a purchase before a user is set, in the words it always used', async () => {
    const a = await load(os);
    const adapter = a.createSubscriptionAdapter();
    await expect(adapter.purchase(buy)).rejects.toThrow(
      'RevenueCat not configured'
    );

    a.configureSubscriptionPayments({ keys: { [os]: 'store_key' } });
    await expect(adapter.purchase(buy)).rejects.toThrow(
      'RevenueCat user not set. Call setStoreUser() first.'
    );
    expect(storeSdk!.purchasePackage).not.toHaveBeenCalled();
  });

  it('warns instead of throwing when the store SDK is not installed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    storeSdk = undefined;
    const a = await load(os);
    a.configureSubscriptionPayments({ keys: { [os]: 'store_key' } });

    await expect(a.setSubscriptionUser('user-1')).resolves.toBeUndefined();

    expect(warn).toHaveBeenCalledWith(
      '[subscription] RevenueCat RN not configured'
    );
    expect(a.hasSubscriptionUser()).toBe(false);
  });
});

describe('Web Billing on the web', () => {
  async function signedIn() {
    const a = await load('web');
    a.configureSubscriptionPayments({ keys: { web: 'rcb_key' } });
    const adapter = a.createSubscriptionAdapter();
    await adapter.setUserId!('user-1', 'ada@example.com');
    return { a, adapter };
  }

  it('reads the catalog as the one shared anonymous user, without a currency', async () => {
    const a = await load('web');
    a.configureSubscriptionPayments({ keys: { web: 'rcb_key' } });

    const offerings = await a
      .createSubscriptionAdapter()
      .getOfferings({ currency: 'EUR' });

    expect(web.configure).toHaveBeenCalledWith({
      apiKey: 'rcb_key',
      appUserId: '$RCAnonymousID:pricing_viewer',
    });
    expect(web.generate).not.toHaveBeenCalled();
    expect(web.instance.getOfferings).toHaveBeenCalledWith(undefined);
    expect(
      offerings.all.default.availablePackages[0].product.subscriptionOptions
    ).toEqual({
      base: {
        id: 'base',
        trial: {
          periodDuration: 'P7D',
          price: 0,
          priceString: '$0',
          cycleCount: 1,
        },
        introPrice: null,
      },
    });
  });

  it('returns at once for a user whose sign-in is under way', async () => {
    const a = await load('web');
    a.configureSubscriptionPayments({ keys: { web: 'rcb_key' } });

    await Promise.all([
      a.setSubscriptionUser('user-1'),
      a.setSubscriptionUser('user-1'),
    ]);

    expect(
      web.configure.mock.calls.filter(
        ([config]) => (config as { appUserId: string }).appUserId === 'user-1'
      )
    ).toHaveLength(1);
  });

  it('still applies a sign-in that a sign-out overtook', async () => {
    const a = await load('web');
    a.configureSubscriptionPayments({ keys: { web: 'rcb_key' } });

    const pending = a.setSubscriptionUser('user-1');
    await a.clearSubscriptionUser();
    await pending;

    expect(a.hasSubscriptionUser()).toBe(true);
  });

  it('buys with the customer email, and converts the customer', async () => {
    const { adapter } = await signedIn();

    const result = await adapter.purchase({
      ...buy,
      customerEmail: 'ada@example.com',
    });

    expect(web.instance.purchase).toHaveBeenCalledWith({
      rcPackage: web.pkg,
      customerEmail: 'ada@example.com',
    });
    expect(result).toEqual({
      customerInfo: {
        activeSubscriptions: ['pro_monthly'],
        entitlements: {
          active: {
            pro: {
              identifier: 'pro',
              productIdentifier: 'pro_monthly',
              expirationDate: '2027-02-01T00:00:00.000Z',
              willRenew: true,
              store: 'rc_billing',
            },
          },
        },
      },
    });
    await expect(adapter.getCustomerInfo()).resolves.toMatchObject({
      managementUrl: 'https://billing.example/manage',
    });
    await expect(adapter.restorePurchases!()).resolves.toMatchObject({
      managementUrl: 'https://billing.example/manage',
    });
  });

  it('rejects a cancelled or failed purchase with the SDK’s own error', async () => {
    const { adapter } = await signedIn();
    const cancelled = new web.PurchasesError(1, 'User cancelled');
    web.instance.purchase.mockRejectedValueOnce(cancelled);
    await expect(adapter.purchase(buy)).rejects.toBe(cancelled);

    const failed = new web.PurchasesError(7, 'Card declined');
    web.instance.purchase.mockRejectedValueOnce(failed);
    await expect(adapter.purchase(buy)).rejects.toBe(failed);

    const offline = new Error('Network down');
    web.instance.getOfferings.mockRejectedValueOnce(offline);
    await expect(adapter.purchase(buy)).rejects.toBe(offline);
  });

  it('completes a purchase whose user signed out while the checkout was open', async () => {
    const { a, adapter } = await signedIn();
    web.instance.purchase.mockImplementationOnce(async () => {
      await a.clearSubscriptionUser();
      return {
        customerInfo: { activeSubscriptions: [], entitlements: {} },
      } as never;
    });

    await expect(adapter.purchase(buy)).resolves.toEqual({
      customerInfo: { activeSubscriptions: [], entitlements: { active: {} } },
    });
  });

  it('refuses a purchase before a user is set, in the words it always used', async () => {
    const a = await load('web');
    const adapter = a.createSubscriptionAdapter();
    await expect(adapter.purchase(buy)).rejects.toThrow(
      'RevenueCat not configured'
    );
    a.configureSubscriptionPayments({ keys: { web: 'rcb_key' } });
    await expect(adapter.purchase(buy)).rejects.toThrow(
      'RevenueCat user not set. Call setRevenueCatUser() first.'
    );
  });

  it('warns, and sets nobody, without a key', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const a = await load('web');

    await expect(a.setSubscriptionUser('user-1')).resolves.toBeUndefined();

    expect(warn).toHaveBeenCalledWith(
      '[subscription] RevenueCat not configured'
    );
    expect(web.configure).not.toHaveBeenCalled();
  });
});

describe('Web Billing on Windows', () => {
  it('signs in and reads through the web SDK with the Windows key', async () => {
    const a = await load('windows');
    a.configureSubscriptionPayments({ keys: { windows: 'rcb_windows' } });
    const adapter = a.createSubscriptionAdapter();

    expect(adapter.usesNativeIap).toBe(false);
    await adapter.setUserId!('user-1');
    expect(web.configure).toHaveBeenCalledWith({
      apiKey: 'rcb_windows',
      appUserId: 'user-1',
    });
    await expect(adapter.getOfferings()).resolves.toMatchObject({
      all: { default: { identifier: 'default' } },
    });
    await expect(adapter.getCustomerInfo()).resolves.toMatchObject({
      activeSubscriptions: ['pro_monthly'],
    });
  });

  it('keeps working when the host replaces purchase (spread, unbound methods)', async () => {
    const a = await load('windows');
    a.configureSubscriptionPayments({ keys: { windows: 'rcb_windows' } });
    const webAdapter = a.createSubscriptionAdapter();
    const { setUserId, getOfferings, restorePurchases } = webAdapter;
    const wrapped = { ...webAdapter, purchase: vi.fn() };

    await setUserId!('user-1');
    await expect(getOfferings()).resolves.toMatchObject({ current: null });
    await expect(restorePurchases!()).resolves.toMatchObject({
      managementUrl: 'https://billing.example/manage',
    });
    await expect(wrapped.getCustomerInfo()).resolves.toMatchObject({
      activeSubscriptions: ['pro_monthly'],
    });
  });

  it('opens the web checkout and reports it as a notice, when given the site', async () => {
    const a = await load('windows');
    a.configureSubscriptionPayments({
      keys: { windows: 'rcb_windows' },
      siteUrl: 'https://example.com',
    });
    const adapter = a.createSubscriptionAdapter({
      language: () => 'zh-Hant',
      checkoutOpenedMessage: () => 'Opened in your browser (localized).',
    });
    await adapter.setUserId!('user-1');

    const rejection = await adapter.purchase(buy).catch(error => error);

    expect(reactNative.Linking.openURL).toHaveBeenCalledWith(
      'https://example.com/zh-hant/checkout?kind=subscription&package=%24rc_monthly&offering=default'
    );
    const { isCheckoutElsewhere } =
      await import('../src/adapters/checkout-elsewhere');
    expect(isCheckoutElsewhere(rejection)).toBe(true);
    expect(rejection.message).toBe('Opened in your browser (localized).');
    expect(web.instance.purchase).not.toHaveBeenCalled();
  });

  it('reports a browser that did not open as an error, in the host’s words', async () => {
    const a = await load('windows');
    a.configureSubscriptionPayments({
      keys: { windows: 'rcb_windows' },
      siteUrl: 'https://example.com',
    });
    const adapter = a.createSubscriptionAdapter({
      checkoutOpenFailedMessage: url => `Could not open ${url}`,
    });
    await adapter.setUserId!('user-1');
    reactNative.Linking.openURL.mockRejectedValueOnce(new Error('no browser'));

    const rejection = await adapter.purchase(buy).catch(error => error);

    expect(rejection.message).toBe(
      'Could not open https://example.com/en/checkout?kind=subscription&package=%24rc_monthly&offering=default'
    );
    expect(rejection.checkoutOpened).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// The API an app uses: no store named, no platform wired by hand.

const keys = {
  ios: 'appl_ios',
  macos: 'appl_mac',
  android: 'goog_android',
  web: 'rcb_web',
  windows: 'rcb_windows',
};

describe('configureSubscriptionPayments + createSubscriptionAdapter', () => {
  it.each([
    ['ios', 'appl_ios'],
    ['macos', 'appl_mac'],
    ['android', 'goog_android'],
  ])(
    'on %s: the store, with that platform’s key, as it always signed in',
    async (os, key) => {
      const a = await load(os);
      a.configureSubscriptionPayments({ keys, siteUrl: 'https://example.com' });
      const adapter = a.createSubscriptionAdapter();

      // The store account is the buyer: an anonymous app user can subscribe.
      expect(adapter.usesNativeIap).toBe(true);
      expect(a.hasSubscriptionUser()).toBe(false);
      // Nothing before a user (the SDK is configured as the first user).
      await expect(adapter.getOfferings()).resolves.toEqual({
        all: {},
        current: null,
      });
      expect(storeSdk!.configure).not.toHaveBeenCalled();

      await a.setSubscriptionUser('user-1', 'ada@example.com');
      expect(storeSdk!.configure).toHaveBeenCalledWith({
        apiKey: key,
        appUserID: 'user-1',
      });
      expect(storeSdk!.setEmail).toHaveBeenCalledWith('ada@example.com');
      expect(a.hasSubscriptionUser()).toBe(true);
      await expect(adapter.purchase(buy)).resolves.toMatchObject({
        customerInfo: { activeSubscriptions: ['pro_monthly'] },
      });
      expect(web.configure).not.toHaveBeenCalled();

      await a.clearSubscriptionUser();
      expect(storeSdk!.logOut).toHaveBeenCalled();
      expect(a.hasSubscriptionUser()).toBe(false);
    }
  );

  it('lets an app require sign-in on a store platform (usesNativeIap: false)', async () => {
    const a = await load('ios');
    a.configureSubscriptionPayments({ keys });
    expect(
      a.createSubscriptionAdapter({ usesNativeIap: false }).usesNativeIap
    ).toBe(false);
  });

  it('on the web: Web Billing in the page, catalog readable signed out', async () => {
    const a = await load('web');
    a.configureSubscriptionPayments({ keys });
    const adapter = a.createSubscriptionAdapter({ usesNativeIap: true });

    // Web Billing needs an account, whatever the option says.
    expect(adapter.usesNativeIap).toBe(false);
    await expect(adapter.getOfferings()).resolves.toMatchObject({
      all: { default: { identifier: 'default' } },
    });
    expect(web.configure).toHaveBeenCalledWith({
      apiKey: 'rcb_web',
      appUserId: '$RCAnonymousID:pricing_viewer',
    });

    await adapter.setUserId!('user-1', 'ada@example.com');
    expect(a.hasSubscriptionUser()).toBe(true);
    await adapter.purchase({ ...buy, customerEmail: 'ada@example.com' });
    expect(web.instance.purchase).toHaveBeenCalledWith(
      expect.objectContaining({ customerEmail: 'ada@example.com' })
    );
    expect(lib.refreshSubscription).not.toHaveBeenCalled();
  });

  it('sells nothing, quietly, on a platform without a key', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const a = await load('web');
    a.configureSubscriptionPayments({ keys: { ios: 'appl_ios' } });
    await a.setSubscriptionUser('user-1');
    expect(warn).toHaveBeenCalledWith(
      '[subscription] RevenueCat not configured'
    );
    expect(a.hasSubscriptionUser()).toBe(false);
    expect(web.configure).not.toHaveBeenCalled();
  });

  describe('on Windows', () => {
    const active = () => {
      for (const [, listener] of reactNative.AppState.addEventListener.mock
        .calls) {
        listener('active');
      }
    };

    async function signedIn(options = {}) {
      const a = await load('windows');
      a.configureSubscriptionPayments({
        keys,
        siteUrl: 'https://example.com',
      });
      const adapter = a.createSubscriptionAdapter(options);
      await adapter.setUserId!('user-1');
      return { a, adapter };
    }

    it('opens the browser checkout itself and rejects with the notice the pages translate', async () => {
      const { adapter } = await signedIn({
        language: () => 'zh-Hant',
        workspaceId: () => 'ws-1',
      });
      expect(adapter.usesNativeIap).toBe(false);
      expect(web.configure).toHaveBeenCalledWith({
        apiKey: 'rcb_windows',
        appUserId: 'user-1',
      });

      const rejection = await adapter.purchase(buy).catch(error => error);

      const url =
        'https://example.com/zh-hant/checkout?kind=subscription&workspace=ws-1&package=%24rc_monthly&offering=default';
      expect(reactNative.Linking.openURL).toHaveBeenCalledWith(url);
      expect(web.instance.purchase).not.toHaveBeenCalled();
      const { isCheckoutElsewhere, purchaseFeedback, CHECKOUT_OPENED_TEXT } =
        await import('../src/adapters/checkout-elsewhere');
      expect(isCheckoutElsewhere(rejection)).toBe(true);
      expect(rejection).toMatchObject({ url, localized: false });
      // The pages: the host's `t`, else the English default.
      expect(purchaseFeedback(rejection, (_key, fallback) => fallback)).toEqual(
        { notice: CHECKOUT_OPENED_TEXT, error: null }
      );
      expect(
        purchaseFeedback(rejection, key =>
          key === 'checkout_opened' ? 'Im Browser geöffnet.' : key
        )
      ).toEqual({ notice: 'Im Browser geöffnet.', error: null });
    });

    it('keeps a sentence the host gave the adapter', async () => {
      const { adapter } = await signedIn({
        checkoutOpenedMessage: () => 'Opened (host).',
      });
      const rejection = await adapter.purchase(buy).catch(error => error);
      const { purchaseFeedback } =
        await import('../src/adapters/checkout-elsewhere');
      expect(rejection.localized).toBe(true);
      expect(purchaseFeedback(rejection, () => 'translated')).toEqual({
        notice: 'Opened (host).',
        error: null,
      });
    });

    it('reports a browser that did not open as an error the pages translate', async () => {
      const { adapter } = await signedIn();
      reactNative.Linking.openURL.mockRejectedValueOnce(
        new Error('no browser')
      );
      const rejection = await adapter.purchase(buy).catch(error => error);
      const { purchaseFeedback, checkoutOpenFailedUrl } =
        await import('../src/adapters/checkout-elsewhere');
      const url =
        'https://example.com/en/checkout?kind=subscription&package=%24rc_monthly&offering=default';
      expect(checkoutOpenFailedUrl(rejection)).toBe(url);
      expect(purchaseFeedback(rejection, (_key, fallback) => fallback)).toEqual(
        {
          notice: null,
          error: `Could not open the subscription page in your browser (${url}).`,
        }
      );
    });

    it('reads the subscription again when the buyer returns from the browser', async () => {
      const { adapter } = await signedIn();
      active();
      expect(lib.refreshSubscription).not.toHaveBeenCalled();

      await adapter.purchase(buy).catch(() => undefined);
      active();
      expect(lib.refreshSubscription).toHaveBeenCalledTimes(1);
    });

    it('refreshes once however often it is configured, and survives a failing refresh', async () => {
      const { a, adapter } = await signedIn();
      a.configureSubscriptionPayments({
        keys,
        siteUrl: 'https://example.com',
      });
      await adapter.setUserId!('user-1');
      lib.refreshSubscription.mockRejectedValueOnce(new Error('offline'));
      await adapter.purchase(buy).catch(() => undefined);
      active();
      active();
      expect(lib.refreshSubscription).toHaveBeenCalledTimes(2);
    });
  });
});
