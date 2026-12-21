'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { setAppearanceAction } from '@/app/[locale]/settings/actions';
import { applyThemeChoice, isMode, isTheme, MODES, THEMES, type Mode, type Theme } from '@/lib/theme';

export function AppearanceForm({ theme, mode }: { theme: Theme; mode: Mode }) {
  const t = useTranslations('settings.appearance');
  const router = useRouter();
  const [selectedTheme, setSelectedTheme] = useState<Theme>(theme);
  const [selectedMode, setSelectedMode] = useState<Mode>(mode);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    setBusy(true);
    try {
      const formData = new FormData();
      formData.set('theme', selectedTheme);
      formData.set('mode', selectedMode);
      await setAppearanceAction(formData);
      applyThemeChoice({ theme: selectedTheme, mode: selectedMode });
      setSaved(true);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="grid max-w-md gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="text-muted">{t('theme')}</span>
          <select
            className="k-input mt-1 w-full"
            value={selectedTheme}
            onChange={(event) => {
              if (isTheme(event.target.value)) setSelectedTheme(event.target.value);
            }}
          >
            {THEMES.map((item) => (
              <option key={item} value={item}>
                {t(`themes.${item}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('mode')}</span>
          <select
            className="k-input mt-1 w-full"
            value={selectedMode}
            onChange={(event) => {
              if (isMode(event.target.value)) setSelectedMode(event.target.value);
            }}
          >
            {MODES.map((item) => (
              <option key={item} value={item}>
                {t(`modes.${item}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="k-btn" disabled={busy}>
          {t('save')}
        </button>
        {saved ? <span className="text-xs text-success">{t('saved')}</span> : null}
      </div>
    </form>
  );
}
