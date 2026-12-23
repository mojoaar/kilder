'use client';

import { useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { Snowflake } from 'lucide-react';
import { seasonalEffectFor } from '@/lib/seasonal';
import { useSeasonalEffects } from './use-seasonal-effects';

const subscribe = () => () => {};

export function SeasonalToggle({ siteEnabled }: { siteEnabled: boolean }) {
  const t = useTranslations('seasonal');
  const [userEnabled, setUserEnabled] = useSeasonalEffects();
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  if (!mounted || !siteEnabled || seasonalEffectFor() === null) return null;

  const label = userEnabled ? t('turnOff') : t('turnOn');

  return (
    <button
      type="button"
      onClick={() => setUserEnabled(!userEnabled)}
      aria-label={label}
      aria-pressed={userEnabled}
      title={label}
      className="k-btn k-btn-ghost !px-2"
    >
      <Snowflake className={`h-4 w-4 ${userEnabled ? 'text-accent' : 'text-muted opacity-60'}`} />
    </button>
  );
}
