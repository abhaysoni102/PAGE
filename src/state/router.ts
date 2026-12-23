import { useEffect, useState } from 'react';

/**
 * Hash routing.
 *
 * GitHub Pages serves static files with no rewrite rules, so a path-based
 * router 404s on refresh or on a shared deep link. Hash routes never hit the
 * server, which makes them the correct choice here rather than a compromise.
 */

export type Route =
  | { view: 'home' }
  | { view: 'deadlines'; id?: string }
  | { view: 'strategy'; id?: string }
  | { view: 'plans'; id?: string }
  | { view: 'execution'; id?: string }
  | { view: 'review' }
  | { view: 'calendar' }
  | { view: 'settings' };

export type ViewName = Route['view'];

export const VIEWS: ViewName[] = [
  'home', 'deadlines', 'strategy', 'plans', 'execution', 'review', 'calendar', 'settings',
];

export const VIEW_LABEL: Record<ViewName, string> = {
  home: 'Home',
  deadlines: 'Deadlines',
  strategy: 'Strategy',
  plans: 'Plans',
  execution: 'Execution',
  review: 'Review',
  calendar: 'Calendar',
  settings: 'Settings',
};

export function parseHash(hash: string): Route {
  const clean = hash.replace(/^#\/?/, '');
  const [view, id] = clean.split('/');
  const name = (VIEWS as string[]).includes(view) ? (view as ViewName) : 'home';
  if (name === 'deadlines' || name === 'strategy' || name === 'plans' || name === 'execution') {
    return id ? ({ view: name, id } as Route) : ({ view: name } as Route);
  }
  return { view: name } as Route;
}

export function hrefFor(view: ViewName, id?: string): string {
  return id ? `#/${view}/${id}` : `#/${view}`;
}

export function navigate(view: ViewName, id?: string): void {
  window.location.hash = hrefFor(view, id).slice(1);
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
