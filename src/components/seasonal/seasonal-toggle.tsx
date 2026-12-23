'use client';

import { useTranslations } from 'next-intl';
import { Snowflake } from 'lucide-react';
import { useSeasonalEffects } from './use-seasonal-effects';
import { useSeasonalEffect } from './seasonal-store';

export function SeasonalToggle({ siteEnabled }: { siteEnabled: boolean }) {
  const t = useTranslations('seasonal');
  const [userEnabled, setUserEnabled] = useSeasonalEffects();
  const effect = useSeasonalEffect();

  if (!siteEnabled || effect === null) return null;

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
