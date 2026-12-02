const rawBase = (import.meta.env.BASE_URL ?? '/').replace(/\/+$/, '');

/**
 * 为站内根路径自动拼接 Astro `base` 前缀（例如 `/MyFirstWeb`）。
 */
export function withBase(path: string): string {
  if (!path) return rawBase ? `${rawBase}/` : '/';
  if (
    /^(https?:|mailto:|tel:|data:)/i.test(path) ||
    path.startsWith('#') ||
    path.startsWith('//')
  ) {
    return path;
  }

  const normalized = path.startsWith('/') ? path : `/${path}`;
  if (!rawBase) return normalized;
  if (normalized === rawBase || normalized.startsWith(`${rawBase}/`)) {
    return normalized;
  }
  return normalized === '/' ? `${rawBase}/` : `${rawBase}${normalized}`;
}

/**
 * 去除路径中的 `base` 前缀，返回规范化后的站内路由用于导航高亮匹配。
 */
export function stripBase(pathname: string): string {
  if (!rawBase) return pathname || '/';
  if (pathname === rawBase || pathname === `${rawBase}/`) return '/';
  if (pathname.startsWith(`${rawBase}/`)) {
    return pathname.slice(rawBase.length) || '/';
  }
  return pathname || '/';
}
