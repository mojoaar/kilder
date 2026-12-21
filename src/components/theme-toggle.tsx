'use client';

import { Moon, Sun } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  applyThemeChoice,
  isTheme,
  type ThemeChoice,
} from '@/lib/theme';

/** Flips between light and dark and remembers the choice in cookie + localStorage. */
export function ThemeToggle() {
  const t = useTranslations('theme');

  function toggle() {
    const root = document.documentElement;
    const theme = isTheme(root.dataset.kTheme) ? root.dataset.kTheme : 'fjord';
    const mode = root.dataset.kMode === 'dark' ? 'light' : 'dark';
    const choice: ThemeChoice = { theme, mode };
    applyThemeChoice(choice);
  }

  return (
    <button type="button" onClick={toggle} className="k-btn k-btn-ghost !px-2" aria-label={t('label')} title={t('label')}>
      <Sun size={16} className="k-icon-light" aria-hidden />
      <Moon size={16} className="k-icon-dark" aria-hidden />
    </button>
  );
}
