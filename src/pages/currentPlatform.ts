import { UI_PLATFORM } from '@sudobility/ui';
import { SubscriptionPlatform } from '@sudobility/types';

/**
 * The subscription platform this build runs on: what a page compares the
 * backend subscription's platform against when the app passes no
 * `currentPlatform`.
 *
 * One package runs in the browser and on every React Native store, so "the
 * platform I am on" is read from `UI_PLATFORM`; a fixed default would report
 * every non-web user's own subscription as bought elsewhere. Windows bills
 * through RevenueCat Web Billing, so its purchases are recorded under Web.
 */
export function getCurrentSubscriptionPlatform(): SubscriptionPlatform {
  switch (UI_PLATFORM) {
    case 'ios':
      return SubscriptionPlatform.iOS;
    case 'android':
      return SubscriptionPlatform.Android;
    case 'macos':
      return SubscriptionPlatform.macOS;
    default:
      return SubscriptionPlatform.Web;
  }
}
