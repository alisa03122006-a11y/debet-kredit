import { useEffect, useState } from 'react';
import { IconMoon, IconSun } from './icons';
import { cn } from '@/lib/utils';

function readTheme(): 'light' | 'dark' {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function ThemeToggle({ className }: { className?: string }) {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => readTheme());

  // Синхронизация, если тему поменяла страница, в которую встроена игра (data-theme)
  useEffect(() => {
    const obs = new MutationObserver(() => setTheme(readTheme()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  const toggle = (value: 'light' | 'dark') => {
    document.documentElement.classList.toggle('dark', value === 'dark');
    setTheme(value);
    try {
      localStorage.setItem('dk-theme', value); // запоминаем только явный выбор игрока
    } catch {
      /* хранилище недоступно — тема просто не запомнится */
    }
  };

  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      onClick={() => toggle(next)}
      aria-label={next === 'dark' ? 'Включить тёмную тему' : 'Включить светлую тему'}
      title={next === 'dark' ? 'Тёмная тема' : 'Светлая тема'}
      className={cn(
        'inline-flex h-9 w-9 items-center justify-center rounded-btn text-muted transition-colors duration-200 ease-ui',
        'hover:bg-bg hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand cursor-pointer',
        className,
      )}
    >
      {theme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
    </button>
  );
}
