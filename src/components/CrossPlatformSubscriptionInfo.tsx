import {
  Button,
  Column,
  Heading,
  Text,
  openUrl,
} from '@sudobility/ui/components';
import type {
  SubscriptionPlatform,
  BackendSubscriptionResult,
} from '@sudobility/types';

const PLATFORM_NAMES: Record<string, string> = {
  web: 'Web',
  ios: 'iOS',
  android: 'Android',
  macos: 'macOS',
};

export interface CrossPlatformSubscriptionInfoProps {
  backendSubscription: BackendSubscriptionResult;
  managementUrl?: string;
  currentPlatform: SubscriptionPlatform;
}

/** Read-only panel for a subscription bought on another platform. */
export function CrossPlatformSubscriptionInfo({
  backendSubscription,
  managementUrl,
}: CrossPlatformSubscriptionInfoProps) {
  const platformName = backendSubscription.platform
    ? (PLATFORM_NAMES[backendSubscription.platform] ??
      backendSubscription.platform)
    : 'another platform';

  return (
    <Column
      spacing='md'
      align='center'
      className='col-span-full rounded-xl border border-warning/20 bg-warning/10 p-6'
    >
      <Heading level={3} size='lg' weight='semibold' align='center'>
        Subscription Active
      </Heading>

      <Column spacing='sm' align='center'>
        <Text size='sm' align='center'>
          {`Entitlements: ${backendSubscription.entitlements.join(', ')}`}
        </Text>
        {backendSubscription.subscriptionStartedAt && (
          <Text size='sm' align='center'>
            {`Subscribed since: ${new Date(
              backendSubscription.subscriptionStartedAt
            ).toLocaleDateString()}`}
          </Text>
        )}
      </Column>

      <Text size='sm' color='warning' align='center'>
        {`Your subscription was purchased on ${platformName}. To manage your subscription, please visit your ${platformName} settings.`}
      </Text>

      {managementUrl && (
        // A new tab on the web, the system browser or store on React Native.
        <Button variant='primary' onClick={() => void openUrl(managementUrl)}>
          Manage Subscription
        </Button>
      )}
    </Column>
  );
}
