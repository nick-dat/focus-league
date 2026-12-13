// Light and dark mode. Starts from the device's setting; a choice made with the switch is remembered here.
import { useState } from 'preact/hooks';

type Theme = 'light' | 'dark';
const KEY = 'fl.theme';
const media = window.matchMedia('(prefers-color-scheme: dark)');
const saved = (): Theme | null => {
  const t = localStorage.getItem(KEY);
  return t === 'light' || t === 'dark' ? t : null;
};
const current = (): Theme => saved() ?? (media.matches ? 'dark' : 'light');
const apply = (t: Theme) => {
  document.documentElement.dataset.theme = t;
};

apply(current());
media.addEventListener?.('change', () => !saved() && apply(current()));

export function ThemeButton() {
  const [t, setT] = useState<Theme>(current());
  const flip = () => {
    const next: Theme = t === 'dark' ? 'light' : 'dark';
    localStorage.setItem(KEY, next);
    apply(next);
    setT(next);
  };
  return (
    <button class="theme-btn" onClick={flip} aria-label={t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} title={t === 'dark' ? 'Light mode' : 'Dark mode'}>
      {t === 'dark' ? (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        </svg>
      )}
    </button>
  );
}
