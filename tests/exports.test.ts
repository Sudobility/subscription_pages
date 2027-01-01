/// <reference types="node" />
/**
 * The public surface: every name the web package and the former
 * React Native package exported, on the entry they are on here,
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
import * as firebase from '../src/firebase';

/** Runtime exports the web package (0.0.x) had at its root. */
const WEB_ROOT_EXPORTS = [
  'SubscriptionByDurationPage',
  'SubscriptionByOfferPage',
  'configureRevenueCatAdapter',
  'createRevenueCatAdapter',
  'setRevenueCatUser',
  'clearRevenueCatUser',
  'hasRevenueCatUser',
  'SafeSubscriptionContext',
  'STUB_SUBSCRIPTION_VALUE',
  'useSafeSubscription',
  'LazySubscriptionProvider',
];

/** Runtime exports the former React Native package had at its root. */
const RN_ROOT_EXPORTS = [
  ...WEB_ROOT_EXPORTS.filter(name => name !== 'LazySubscriptionProvider'),
  'configureRevenueCatRNAdapter',
  'createRevenueCatRNAdapter',
  'setRevenueCatRNUser',
  'clearRevenueCatRNUser',
  'hasRevenueCatRNUser',
];

/** Exports on another entry point, and which one. */
const MOVED: Record<string, Record<string, unknown>> = {
  LazySubscriptionProvider: firebase,
};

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
  it.each(WEB_ROOT_EXPORTS)('has the web export %s', name => {
    const entry = MOVED[name] ?? (root as Record<string, unknown>);
    expect(entry[name]).toBeDefined();
  });

  it.each(RN_ROOT_EXPORTS)('has the former React Native export %s', name => {
    expect((root as Record<string, unknown>)[name]).toBeDefined();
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
