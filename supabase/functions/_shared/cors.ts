const DEFAULT_ALLOWED_ORIGINS = [
  'https://www.ignitedrivingacademy.com',
  'https://ignitedrivingacademy.com',
  'https://book.ignitedrivingacademy.com',
  'https://staff.ignitedrivingacademy.com',
  'https://diary.ignitedrivingacademy.com',
  'https://operations.ignitedrivingacademy.com',
  'https://admin.ignitedrivingacademy.com',
];

export function buildCorsHeaders(req: Request): Record<string, string> | null {
  const origin = req.headers.get('origin');
  const envAllowed = (Deno.env.get('CORS_ALLOWED_ORIGINS') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allowSet = new Set([...DEFAULT_ALLOWED_ORIGINS, ...envAllowed]);

  if (!origin) {
    return {
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, apikey, x-client-info',
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    };
  }

  const isLocalDev = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  if (!allowSet.has(origin) && !isLocalDev) {
    return null;
  }

  return {
    'Access-Control-Allow-Origin': origin,
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, apikey, x-client-info',
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  };
}
