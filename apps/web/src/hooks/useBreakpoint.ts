// Responsive breakpoints: desktop ≥1200, tablet 768–1199, mobile <768.
import { useEffect, useState } from 'react';

export type Breakpoint = 'desktop' | 'tablet' | 'mobile';

/** True when the viewport matches the desktop/media query string. */
function useMedia(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia(query).matches : false,
  );

  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = (e: MediaQueryListEvent) => setMatches(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}

export function useBreakpoint(): Breakpoint {
  const isDesktop = useMedia('(min-width: 1200px)');
  const isTablet = useMedia('(min-width: 768px) and (max-width: 1199px)');
  if (isDesktop) return 'desktop';
  if (isTablet) return 'tablet';
  return 'mobile';
}

export function useIsDesktop(): boolean {
  return useBreakpoint() === 'desktop';
}

export function useIsMobile(): boolean {
  return useBreakpoint() === 'mobile';
}