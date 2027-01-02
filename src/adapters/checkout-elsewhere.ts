/**
 * A purchase that continues outside the app.
 *
 * Where the app cannot run a checkout itself (React Native Windows: the
 * RevenueCat web SDK draws its checkout into `document`, which React Native
 * lacks), the host's adapter opens the web app's subscription page in the
 * browser and rejects its `purchase` with this error: nothing was bought
 * here, and nothing failed either. The subscription pages show its message
 * as a notice, not as an error. The web and the platform stores never
 * raise it.
 */

/** The mark on the error; also what the credit apps' adapters use. */
export interface CheckoutElsewhereError extends Error {
  checkoutOpened: true;
  /** The address that was opened, when the adapter knows it. */
  url?: string;
  /**
   * False when `message` is the adapter's own English sentence (the host
   * gave none): the pages then say it in the host's language (`t`, key
   * `checkout_opened`). Absent or true: `message` is shown as it is.
   */
  localized?: boolean;
}

/**
 * The English of the notice shown once the checkout was opened in the
 * browser; the pages ask the host's `t` for `checkout_opened` first.
 */
export const CHECKOUT_OPENED_TEXT =
  'Checkout opened in your browser. Sign in there with this account to subscribe; your subscription updates when you return.';

/**
 * The English of the error shown when the browser could not be opened; the
 * pages ask the host's `t` for `checkout_open_failed` first. `{{url}}` is
 * replaced with the address.
 */
export const CHECKOUT_OPEN_FAILED_TEXT =
  'Could not open the subscription page in your browser ({{url}}).';

/**
 * The error an adapter's `purchase` rejects with once it has sent the buyer
 * to a checkout outside the app. `message` is shown to the buyer as a
 * notice, so a host that raises it passes it already localized.
 */
export function checkoutContinuesElsewhere(
  message: string,
  details: { url?: string; localized?: boolean } = {}
): CheckoutElsewhereError {
  return Object.assign(new Error(message), {
    checkoutOpened: true as const,
    ...details,
  });
}

/** Whether a `purchase` rejection is {@link checkoutContinuesElsewhere}. */
export function isCheckoutElsewhere(
  error: unknown
): error is CheckoutElsewhereError {
  return (
    error instanceof Error &&
    (error as Partial<CheckoutElsewhereError>).checkoutOpened === true
  );
}

/**
 * The address of a browser checkout that could not be opened, when that is
 * what a `purchase` rejection says (the payment library's
 * `browser-open-failed`); null for anything else.
 */
export function checkoutOpenFailedUrl(error: unknown): string | null {
  if (!(error instanceof Error)) return null;
  const failure = error as { code?: unknown; url?: unknown };
  if (failure.code !== 'browser-open-failed') return null;
  return typeof failure.url === 'string' ? failure.url : '';
}

/**
 * What a subscription page shows for a `purchase` rejection: a notice when
 * the checkout went on in the browser, an error otherwise. `loc` is the
 * page's `t` with its fallback.
 */
export function purchaseFeedback(
  error: unknown,
  loc: (key: string, fallback: string) => string
): { notice: string | null; error: string | null } {
  if (isCheckoutElsewhere(error)) {
    return {
      notice:
        error.localized === false
          ? loc('checkout_opened', CHECKOUT_OPENED_TEXT)
          : error.message,
      error: null,
    };
  }
  const url = checkoutOpenFailedUrl(error);
  if (url !== null) {
    return {
      notice: null,
      error: loc('checkout_open_failed', CHECKOUT_OPEN_FAILED_TEXT).replace(
        '{{url}}',
        url
      ),
    };
  }
  return {
    notice: null,
    error: error instanceof Error ? error.message : 'Purchase failed',
  };
}
