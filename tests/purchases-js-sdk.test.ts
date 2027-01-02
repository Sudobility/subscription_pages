/// <reference types="node" />
/**
 * The RevenueCat SDKs are loaded by `@sudobility/payments` and by nothing
 * here: no source file names either of them, so what an iOS, Android or
 * macOS bundle holds of the web SDK (nothing) is the library's to decide.
 * On those platforms the adapter still exports every name, bills through
 * the store, and says so when it is asked for Web Billing.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { usePaymentsPlatform } from './payments-platform';

vi.mock('@sudobility/subscription_lib', () => ({}));

const SRC = join(__dirname, '..', 'src');
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
const sources = walk(SRC).map(path => ({
  name: relative(SRC, path),
  text: readFileSync(path, 'utf8'),
}));

afterEach(() => {
  vi.resetModules();
  vi.doUnmock('@revenuecat/purchases-js');
  vi.doUnmock('@sudobility/ui');
  usePaymentsPlatform('web');
});

describe('where the SDKs are loaded', () => {
  it.each([
    '@revenuecat/purchases-js',
    'purchases-js',
    'react-native-purchases',
  ])('no source file names %s, not even in a comment', sdk => {
    expect(
      sources.filter(({ text }) => text.includes(sdk)).map(({ name }) => name)
    ).toEqual([]);
  });

  it('has no SDK loader of its own any more', () => {
    expect(
      sources
        .map(({ name }) => name)
        .filter(name => /purchases-.*sdk/.test(name))
    ).toEqual([]);
  });

  it('reaches RevenueCat through @sudobility/payments, from the adapter only (the checkout route takes its URL helpers)', () => {
    expect(
      sources
        .filter(({ text }) => /from '@sudobility\/payments'/.test(text))
        .map(({ name }) => name)
    ).toEqual([join('adapters', 'revenuecat.ts'), 'checkout.ts']);
  });
});

describe.each(['ios', 'android', 'macos'])(
  'on %s (the store file of @sudobility/payments, as Metro resolves it)',
  os => {
    const load = async () => {
      vi.resetModules();
      vi.doMock('@sudobility/ui', () => ({ UI_PLATFORM: os }));
      usePaymentsPlatform(os);
      return import('../src/adapters');
    };

    it('exports what every platform exports and bills through the store', async () => {
      const adapters = await load();
      expect(adapters.createSubscriptionAdapter().usesNativeIap).toBe(true);
      for (const name of [
        'configureSubscriptionPayments',
        'createSubscriptionAdapter',
        'setSubscriptionUser',
        'clearSubscriptionUser',
        'hasSubscriptionUser',
      ]) {
        expect(typeof (adapters as Record<string, unknown>)[name], name).toBe(
          'function'
        );
      }
    });

    it('never touches the web SDK', async () => {
      const sdk = vi.fn(() => ({}));
      vi.doMock('@revenuecat/purchases-js', sdk);
      const adapters = await load();
      // The web key is given too, as an app gives every platform's.
      adapters.configureSubscriptionPayments({
        keys: { [os]: 'store_key', web: 'rcb_key' },
      });
      await adapters.createSubscriptionAdapter().getOfferings();
      expect(adapters.hasSubscriptionUser()).toBe(false);
      expect(sdk).not.toHaveBeenCalled();
    });
  }
);
