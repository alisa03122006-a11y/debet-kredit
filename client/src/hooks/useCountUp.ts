import { useEffect, useRef, useState } from 'react';

const ease = (t: number) => 1 - Math.pow(1 - t, 3);

/** Плавно «докручивает» число до нового значения (count-up, 300 мс). */
export function useCountUp(value: number, durationMs = 300): number {
  const [display, setDisplay] = useState(value);
  const fromRef = useRef(value);
  const displayRef = useRef(value);
  displayRef.current = display;

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce || durationMs <= 0) {
      setDisplay(value);
      return;
    }
    fromRef.current = displayRef.current;
    const from = fromRef.current;
    if (from === value) return;
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      setDisplay(from + (value - from) * ease(t));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, durationMs]);

  return display;
}
