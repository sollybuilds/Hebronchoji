import { useState, useEffect } from 'react';

export type AuthRole = 'none' | 'student' | 'teacher' | 'admin';

export type RouteScreen =
  | 'home'
  | 'staff_login'
  | 'student_login'
  | 'student_dashboard'
  | 'teacher'
  | 'admin'
  | 'website';

export type RememberablePath = '/teacher' | '/admin' | '/website';

export interface RouteResolution {
  screen: RouteScreen;
  canonicalPath: string;
  redirect: boolean;
  rememberNext?: RememberablePath;
}

export const NEXT_PATH_STORAGE_KEY = 'school_portal_next_path';

/**
 * Normalize a pathname:
 * - ignore ?query and #hash
 * - lowercase
 * - collapse repeated slashes
 * - strip a trailing "/index.html"
 * - strip a trailing slash (except "/")
 */
export function normalizePath(p: string): string {
  let s = String(p || '/')
    .split('#')[0]
    .split('?')[0]
    .trim()
    .toLowerCase();

  if (!s.startsWith('/')) {
    s = `/${s}`;
  }

  s = s.replace(/\/+/g, '/');

  if (s.length > 1 && s.endsWith('/')) {
    s = s.slice(0, -1);
  }

  if (s.endsWith('/index.html')) {
    s = s.slice(0, -'/index.html'.length) || '/';
  }

  if (s.length > 1 && s.endsWith('/')) {
    s = s.slice(0, -1);
  }

  return s || '/';
}

/**
 * Navigate using the History API, dispatching 'app:navigate' so useCurrentPath() updates.
 * Does nothing if the browser pathname already equals the canonical target.
 */
export function navigate(
  path: string,
  options: { replace?: boolean; keepQuery?: boolean } = {}
): void {
  if (typeof window === 'undefined') return;
  const { replace = false, keepQuery = false } = options;
  const canonicalTarget = normalizePath(path);

  if (window.location.pathname === canonicalTarget) {
    return;
  }

  const nextUrl = keepQuery
    ? `${canonicalTarget}${window.location.search}${window.location.hash}`
    : canonicalTarget;

  if (replace) {
    window.history.replaceState(null, '', nextUrl);
  } else {
    window.history.pushState(null, '', nextUrl);
  }

  window.dispatchEvent(new CustomEvent('app:navigate'));
}

/**
 * Subscribe to browser popstate and internal 'app:navigate' events.
 */
export function useCurrentPath(): string {
  const [path, setPath] = useState<string>(() =>
    typeof window !== 'undefined' ? normalizePath(window.location.pathname) : '/'
  );

  useEffect(() => {
    const syncPath = () => {
      setPath(normalizePath(window.location.pathname));
    };

    window.addEventListener('popstate', syncPath);
    window.addEventListener('app:navigate', syncPath);

    return () => {
      window.removeEventListener('popstate', syncPath);
      window.removeEventListener('app:navigate', syncPath);
    };
  }, []);

  return path;
}

/*
 * ROUTES (path: signed out | student | teacher | admin)
 * /        : home                 | /student          | /teacher | /admin
 * /login   : staff_login          | /student          | /teacher | /admin
 * /student : student_login        | student_dashboard | /teacher | /admin
 * /teacher : /login (remember)    | /student          | teacher  | teacher
 * /admin   : /login (remember)    | /student          | /teacher | admin
 * /website : /login (remember)    | /student          | website  | website
 * Any other path resolves in ONE hop to that user's home above (signed out: "/").
 *
 * Examples:
 * - resolveRoute('/', 'none')         -> { screen: 'home', canonicalPath: '/', redirect: false }
 * - resolveRoute('/login', 'none')    -> { screen: 'staff_login', canonicalPath: '/login', redirect: false }
 * - resolveRoute('/student', 'none')  -> { screen: 'student_login', canonicalPath: '/student', redirect: false }
 * - resolveRoute('/teacher', 'none')  -> { screen: 'staff_login', canonicalPath: '/login', redirect: true, rememberNext: '/teacher' }
 * - resolveRoute('/admin', 'none')    -> { screen: 'staff_login', canonicalPath: '/login', redirect: true, rememberNext: '/admin' }
 * - resolveRoute('/website', 'none')  -> { screen: 'staff_login', canonicalPath: '/login', redirect: true, rememberNext: '/website' }
 * - resolveRoute('/unknown', 'none')  -> { screen: 'home', canonicalPath: '/', redirect: true }
 * - resolveRoute('/', 'student')      -> { screen: 'student_dashboard', canonicalPath: '/student', redirect: true }
 * - resolveRoute('/student','student')-> { screen: 'student_dashboard', canonicalPath: '/student', redirect: false }
 * - resolveRoute('/admin', 'teacher') -> { screen: 'teacher', canonicalPath: '/teacher', redirect: true }
 * - resolveRoute('/website','teacher')-> { screen: 'website', canonicalPath: '/website', redirect: false }
 * - resolveRoute('/teacher', 'admin') -> { screen: 'teacher', canonicalPath: '/teacher', redirect: false }
 * - resolveRoute('/admin', 'admin')   -> { screen: 'admin', canonicalPath: '/admin', redirect: false }
 * - resolveRoute('/website', 'admin') -> { screen: 'website', canonicalPath: '/website', redirect: false }
 */
export function resolveRoute(pathname: string, auth: AuthRole): RouteResolution {
  const path = normalizePath(pathname);

  if (auth === 'student') {
    return {
      screen: 'student_dashboard',
      canonicalPath: '/student',
      redirect: path !== '/student'
    };
  }

  if (auth === 'teacher') {
    if (path === '/website') {
      return { screen: 'website', canonicalPath: '/website', redirect: false };
    }
    return {
      screen: 'teacher',
      canonicalPath: '/teacher',
      redirect: path !== '/teacher'
    };
  }

  if (auth === 'admin') {
    if (path === '/teacher') {
      return { screen: 'teacher', canonicalPath: '/teacher', redirect: false };
    }
    if (path === '/website') {
      return { screen: 'website', canonicalPath: '/website', redirect: false };
    }
    return {
      screen: 'admin',
      canonicalPath: '/admin',
      redirect: path !== '/admin'
    };
  }

  // auth === 'none' (signed out)
  if (path === '/') {
    return { screen: 'home', canonicalPath: '/', redirect: false };
  }
  if (path === '/login') {
    return { screen: 'staff_login', canonicalPath: '/login', redirect: false };
  }
  if (path === '/student') {
    return { screen: 'student_login', canonicalPath: '/student', redirect: false };
  }
  if (path === '/teacher' || path === '/admin' || path === '/website') {
    return {
      screen: 'staff_login',
      canonicalPath: '/login',
      redirect: true,
      rememberNext: path
    };
  }

  return { screen: 'home', canonicalPath: '/', redirect: true };
}
