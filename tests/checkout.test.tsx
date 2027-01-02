/**
 * The web checkout route: reading the request, sending the buyer to the
 * app's store, and the props the subscription pages take from it.
 */
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  CheckoutRoute,
  languageOfPath,
  subscriptionCheckoutProps,
  useCheckoutRequest,
  type CheckoutRedirectOptions,
} from '../src/checkout';
import { render } from './test-utils';

const SEARCH =
  '?kind=subscription&workspace=ws-1&package=%24rc_monthly&offering=default';

function Probe({ location }: { location: string }) {
  const request = useCheckoutRequest(location);
  return <span data-testid='probe'>{JSON.stringify(request)}</span>;
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe('useCheckoutRequest', () => {
  it('reads the request from a search string or a location', async () => {
    const { getByTestId, rerender } = await render(<Probe location={SEARCH} />);
    expect(JSON.parse(getByTestId('probe').textContent!)).toEqual({
      kind: 'subscription',
      packageId: '$rc_monthly',
      offeringId: 'default',
      workspaceId: 'ws-1',
    });
    await rerender(<Probe location='?tab=plans' />);
    expect(getByTestId('probe').textContent).toBe('null');
  });
});

describe('CheckoutRoute', () => {
  const route = (props: Partial<CheckoutRedirectOptions>) => {
    const navigate = vi.fn();
    const element = (
      <CheckoutRoute
        location={{ pathname: '/zh-hant/checkout', search: SEARCH }}
        subscriptionPath='subscription'
        navigate={navigate}
        {...props}
      >
        <span data-testid='waiting'>…</span>
      </CheckoutRoute>
    );
    return { navigate, element };
  };

  it('sends the buyer to the subscription page with the request, once', async () => {
    const { navigate, element } = route({});
    const { getByTestId, rerender } = await render(
      <StrictMode>{element}</StrictMode>
    );
    await flush();

    expect(getByTestId('waiting')).toBeTruthy();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(
      '/zh-hant/subscription?kind=subscription&workspace=ws-1&package=%24rc_monthly&offering=default',
      expect.objectContaining({
        kind: 'subscription',
        packageId: '$rc_monthly',
        offeringId: 'default',
        workspaceId: 'ws-1',
      })
    );

    await rerender(<StrictMode>{element}</StrictMode>);
    await flush();
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('switches the workspace first, and goes on when that fails', async () => {
    const order: string[] = [];
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { navigate, element } = route({
      onWorkspace: async id => {
        order.push(`workspace ${id}`);
        throw new Error('not a member');
      },
      navigate: vi.fn(() => order.push('navigate')),
    });
    void navigate;
    await render(element);
    await flush();
    expect(order).toEqual(['workspace ws-1', 'navigate']);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it('waits while disabled', async () => {
    const { navigate, element } = route({ enabled: false });
    const { rerender } = await render(element);
    await flush();
    expect(navigate).not.toHaveBeenCalled();

    const ready = route({ navigate });
    await rerender(ready.element);
    await flush();
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('falls back when the URL is no request or the app has no such store', async () => {
    const none = route({ location: '/de/checkout?kind=gift' });
    await render(none.element);
    await flush();
    // Not a request: still the language the path starts with.
    expect(none.navigate).toHaveBeenCalledWith('/de', null);

    const credits = route({
      location: '/de/checkout?kind=credits&package=p',
      fallbackPath: '/de/home',
    });
    await render(credits.element);
    await flush();
    expect(credits.navigate).toHaveBeenCalledWith('/de/home', null);

    const language = route({
      location: '/de/checkout?kind=credits&package=p',
    });
    await render(language.element);
    await flush();
    expect(language.navigate).toHaveBeenCalledWith('/de', null);
  });

  it('takes the language from the path when the app gives none', async () => {
    // No `/checkout` segment for the request to read it from.
    const store = route({
      location: { pathname: '/ZH-Hant/pay', search: SEARCH },
    });
    await render(store.element);
    await flush();
    expect(store.navigate).toHaveBeenCalledWith(
      `/zh-hant/subscription${SEARCH}`,
      expect.objectContaining({ language: 'zh-hant' })
    );

    const url = route({
      location: 'https://app.test/fr/somewhere?tab=plans',
    });
    await render(url.element);
    await flush();
    expect(url.navigate).toHaveBeenCalledWith('/fr', null);
  });

  it('lets the app’s own language win, and says en without any', async () => {
    const given = route({ language: 'ja' });
    await render(given.element);
    await flush();
    expect(given.navigate).toHaveBeenCalledWith(
      `/ja/subscription${SEARCH}`,
      expect.objectContaining({ language: 'ja' })
    );

    for (const location of [SEARCH, '/checkout' + SEARCH, '/dashboard/x']) {
      const bare = route({ location, subscriptionPath: undefined });
      await render(bare.element);
      await flush();
      expect(bare.navigate).toHaveBeenCalledWith('/en', null);
    }
  });
});

describe('languageOfPath', () => {
  it('reads the first path segment when it is a language', () => {
    expect(languageOfPath({ pathname: '/de/checkout' })).toBe('de');
    expect(languageOfPath('https://app.test/pt-BR/x?kind=credits')).toBe(
      'pt-br'
    );
    expect(languageOfPath('/zh-hant')).toBe('zh-hant');
    expect(languageOfPath('/dashboard/credits')).toBeUndefined();
    expect(languageOfPath('?kind=credits')).toBeUndefined();
    expect(languageOfPath('kind=credits')).toBeUndefined();
    expect(languageOfPath({ search: '?kind=credits' })).toBeUndefined();
    expect(languageOfPath('/%E0%A4%A/x')).toBeUndefined();
    expect(languageOfPath(null)).toBeUndefined();
  });
});

describe('subscriptionCheckoutProps', () => {
  it('gives the pages their initial offering and package', () => {
    expect(
      subscriptionCheckoutProps({
        kind: 'subscription',
        packageId: '$rc_monthly',
        offeringId: 'default',
        workspaceId: 'ws-1',
      })
    ).toEqual({ initialOfferId: 'default', initialPackageId: '$rc_monthly' });
    expect(subscriptionCheckoutProps({ kind: 'subscription' })).toEqual({});
    expect(
      subscriptionCheckoutProps({ kind: 'credits', packageId: 'p' })
    ).toEqual({});
    expect(subscriptionCheckoutProps(null)).toEqual({});
  });
});
