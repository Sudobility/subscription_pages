/// <reference types="node" />
/**
 * The public surface: the names each entry exports, the ones removed,
 * and an import graph that keeps every entry bundling on both platforms.
 */
import { describe, it, expect, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

vi.mock('@sudobility/subscription_lib', () => ({}));
vi.mock('@sudobility/auth_lib/auth-js', () => ({
  useIsLoggedIn: vi.fn(),
  useAuthUser: vi.fn(),
}));
vi.mock('@sudobility/di/info', () => ({ getInfoService: vi.fn() }));

import * as root from '../src';
import * as adapters from '../src/adapters';
import * as firebase from '../src/firebase';

/** Every runtime export of the root, and of `/firebase` where moved. */
const ROOT_EXPORTS = [
  'SubscriptionByDurationPage',
  'SubscriptionByOfferPage',
  'getCurrentSubscriptionPlatform',
  // The adapter: every platform's key at once, no store named.
  'configureSubscriptionPayments',
  'createSubscriptionAdapter',
  'setSubscriptionUser',
  'clearSubscriptionUser',
  'hasSubscriptionUser',
  'SUBSCRIPTION_PAYMENTS_OPTIONS',
  // A purchase that continues in the browser (Windows).
  'checkoutContinuesElsewhere',
  'isCheckoutElsewhere',
  'checkoutOpenFailedUrl',
  'CHECKOUT_OPENED_TEXT',
  'CHECKOUT_OPEN_FAILED_TEXT',
  // The web checkout route.
  'CheckoutRoute',
  'useCheckoutRedirect',
  'useCheckoutRequest',
  'subscriptionCheckoutProps',
  'parseCheckoutUrl',
  'resolveCheckoutTarget',
  'SafeSubscriptionContext',
  'STUB_SUBSCRIPTION_VALUE',
  'useSafeSubscription',
];

/** The `./adapters` entry: the adapter without the pages. */
const ADAPTERS_EXPORTS = [
  'configureSubscriptionPayments',
  'createSubscriptionAdapter',
  'setSubscriptionUser',
  'clearSubscriptionUser',
  'hasSubscriptionUser',
  'SUBSCRIPTION_PAYMENTS_OPTIONS',
  'checkoutContinuesElsewhere',
  'isCheckoutElsewhere',
  'checkoutOpenFailedUrl',
  'purchaseFeedback',
  'CHECKOUT_OPENED_TEXT',
  'CHECKOUT_OPEN_FAILED_TEXT',
];

/** The names removed in 0.1.10 (`payments/docs/app-migration.md`, (l)). */
const REMOVED = [
  'configureRevenueCatAdapter',
  'createRevenueCatAdapter',
  'setRevenueCatUser',
  'clearRevenueCatUser',
  'hasRevenueCatUser',
  'defaultRevenueCatStore',
  'configureRevenueCatRNAdapter',
  'createRevenueCatRNAdapter',
  'setRevenueCatRNUser',
  'clearRevenueCatRNUser',
  'hasRevenueCatRNUser',
];

const SRC = resolve(__dirname, '../src');
const PKG = JSON.parse(
  readFileSync(resolve(__dirname, '../package.json'), 'utf8')
);

/** Peers an app may not have installed (package.json peerDependenciesMeta). */
const OPTIONAL_PEERS = new RegExp(
  `^(${Object.keys(PKG.peerDependenciesMeta)
    .map(name => name.replace(/[/.]/g, '\\$&'))
    .join('|')})(/|$)`
);

function sourceFile(from: string, specifier: string): string {
  const base = resolve(dirname(from), specifier);
  const found = [
    `${base}.ts`,
    `${base}.tsx`,
    join(base, 'index.ts'),
    join(base, 'index.tsx'),
  ].find(candidate => existsSync(candidate));
  if (!found) throw new Error(`Cannot resolve ${specifier} from ${from}`);
  return found;
}

/**
 * Every package an entry imports statically (`from '…'`), through its own
 * files, including the ones it loads with `import()`. A package loaded only
 * on first use (`import('pkg')`, `require('pkg')` inside a `try`) is not
 * listed: Metro and the web bundlers treat those as optional.
 */
function packagesImportedFrom(entry: string): string[] {
  const seen = new Set<string>();
  const packages = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const text = readFileSync(file, 'utf8');
    for (const [, specifier] of text.matchAll(/\bfrom\s+'([^']+)'/g)) {
      if (specifier.startsWith('.')) visit(sourceFile(file, specifier));
      else packages.add(specifier);
    }
    for (const [, specifier] of text.matchAll(/\bimport\('(\.[^']+)'\)/g)) {
      visit(sourceFile(file, specifier));
    }
  };
  visit(entry);
  return [...packages].sort();
}

describe('package exports', () => {
  it('has exactly these root exports', () => {
    expect(Object.keys(root).sort()).toEqual([...ROOT_EXPORTS].sort());
    expect(Object.keys(firebase)).toEqual(['LazySubscriptionProvider']);
  });

  it('has exactly these ./adapters exports', () => {
    expect(Object.keys(adapters).sort()).toEqual([...ADAPTERS_EXPORTS].sort());
    expect(PKG.exports['./adapters']).toEqual({
      types: './dist/adapters/index.d.ts',
      'react-native': './src/adapters/index.ts',
      import: './dist/adapters/index.js',
      default: './dist/adapters/index.js',
    });
  });

  it.each(REMOVED)('no longer exports %s', name => {
    expect(root).not.toHaveProperty(name);
    expect(adapters).not.toHaveProperty(name);
  });

  it('keeps the pages’ UI out of the ./adapters entry', () => {
    // An app's Jest or a non-UI module can load it: no React, no
    // @sudobility/ui, nothing but the two libraries it maps.
    expect(packagesImportedFrom(join(SRC, 'adapters', 'index.ts'))).toEqual([
      '@sudobility/payments',
      '@sudobility/subscription_lib',
    ]);
  });

  it('declares every entry for web and React Native', () => {
    for (const [entry, conditions] of Object.entries(PKG.exports)) {
      if (entry === './package.json') continue;
      const c = conditions as Record<string, string>;
      expect(c['react-native']).toMatch(/^\.\/src\/.+\.ts$/);
      expect(existsSync(resolve(__dirname, '..', c['react-native']))).toBe(
        true
      );
      expect(c.import).toMatch(/^\.\/dist\/.+\.js$/);
    }
  });

  it('keeps Firebase-auth code out of the root barrel', () => {
    // Metro bundles everything the root imports; an app without
    // @sudobility/auth_lib must still be able to import the root.
    expect(root).not.toHaveProperty('LazySubscriptionProvider');
    expect(typeof firebase.LazySubscriptionProvider).toBe('function');
  });

  it('imports no optional peer statically under the root barrel', () => {
    const packages = packagesImportedFrom(join(SRC, 'index.ts'));

    expect(packages).toContain('@sudobility/subscription_lib');
    expect(packages.filter(name => OPTIONAL_PEERS.test(name))).toEqual([]);
    expect(
      packagesImportedFrom(join(SRC, 'firebase.ts')).filter(name =>
        OPTIONAL_PEERS.test(name)
      )
    ).toEqual(['@sudobility/auth_lib/auth-js', '@sudobility/di/info']);
  });

  it('imports UI only from @sudobility/ui', () => {
    const packages = [
      ...packagesImportedFrom(join(SRC, 'index.ts')),
      ...packagesImportedFrom(join(SRC, 'firebase.ts')),
    ];
    expect(
      packages.filter(name =>
        /^(react-dom|react-native|@sudobility\/(components|design|building_blocks))/.test(
          name
        )
      )
    ).toEqual([]);
  });
});
