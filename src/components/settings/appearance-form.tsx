'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { setAppearanceAction } from '@/app/[locale]/settings/actions';
import { applyThemeChoice, isMode, isTheme, MODES, THEMES, type Mode, type Theme } from '@/lib/theme';
import { WIDTHS, type ColumnCount, type Width } from '@/lib/layout';

export function AppearanceForm({
  theme,
  mode,
  columns,
  width,
}: {
  theme: Theme;
  mode: Mode;
  columns: ColumnCount;
  width: Width;
}) {
  const t = useTranslations('settings.appearance');
  const router = useRouter();
  const [selectedTheme, setSelectedTheme] = useState<Theme>(theme);
  const [selectedMode, setSelectedMode] = useState<Mode>(mode);
  const [selectedColumns, setSelectedColumns] = useState<ColumnCount>(columns);
  const [selectedWidth, setSelectedWidth] = useState<Width>(width);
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
      formData.set('columns', String(selectedColumns));
      formData.set('width', selectedWidth);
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
        <label className="block text-sm">
          <span className="text-muted">{t('width')}</span>
          <select
            className="k-input mt-1 w-full"
            value={selectedWidth}
            onChange={(event) => {
              const next = event.target.value;
              if (next === 'narrow' || next === 'medium' || next === 'wide') setSelectedWidth(next);
            }}
          >
            {WIDTHS.map((item) => (
              <option key={item} value={item}>
                {t(`width${item[0]!.toUpperCase()}${item.slice(1)}` as 'widthNarrow')}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-muted">{t('layout')}</span>
          <select
            className="k-input mt-1 w-full"
            value={selectedColumns}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (next === 1 || next === 2 || next === 3 || next === 4) setSelectedColumns(next);
            }}
          >
            <option value={1}>{t('layoutList')}</option>
            <option value={2}>{t('layout2')}</option>
            <option value={3}>{t('layout3')}</option>
            <option value={4}>{t('layout4')}</option>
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
