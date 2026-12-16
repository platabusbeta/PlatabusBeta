export interface LocationLike {
  pathname: string;
  search: string;
  hash: string;
}

export function isAdminEntryUrl(loc: LocationLike): boolean {
  const cleanPath = loc.pathname.replace(/\/+$/, '') || '/';
  if (cleanPath === '/admin') return true;

  const params = new URLSearchParams(loc.search);
  if (params.has('admin') && params.get('admin') !== '0' && params.get('admin') !== 'false') {
    return true;
  }
  if (params.get('panel') === 'admin') {
    return true;
  }

  const normalizedHash = loc.hash.replace(/^#/, '').replace(/\/+$/, '').toLowerCase();
  return normalizedHash === 'admin' || normalizedHash === '/admin';
}

export function isVerifiedAdminUser(
  user: { email?: string | null; emailVerified?: boolean } | null | undefined,
  adminEmail: string
): boolean {
  if (!user || !user.emailVerified || !user.email) return false;
  return user.email.trim().toLowerCase() === adminEmail.trim().toLowerCase();
}

export function getPublicUrlWithoutAdmin(loc: LocationLike): string {
  const params = new URLSearchParams(loc.search);
  params.delete('admin');
  if (params.get('panel') === 'admin') {
    params.delete('panel');
  }

  let cleanPath = loc.pathname;
  if ((cleanPath.replace(/\/+$/, '') || '/') === '/admin') {
    cleanPath = '/';
  }

  const normalizedHash = loc.hash.replace(/^#/, '').replace(/\/+$/, '').toLowerCase();
  const cleanHash =
    normalizedHash === 'admin' || normalizedHash === '/admin' ? '' : loc.hash;

  const qs = params.toString();
  return `${cleanPath || '/'}${qs ? `?${qs}` : ''}${cleanHash}`;
}
