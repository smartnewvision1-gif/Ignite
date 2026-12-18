import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export type IgniteRole = 'owner' | 'admin' | 'instructor' | 'customer';

export interface AuthContext {
  userId: string;
  email: string;
  roles: IgniteRole[];
  aal: string;
}

export function createServiceClient() {
  const url = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function authenticateRequest(req: Request): Promise<AuthContext | null> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return null;
  const jwt = authHeader.slice(7).trim();
  if (!jwt) return null;

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false },
  });

  const { data: userData, error } = await userClient.auth.getUser();
  if (error || !userData?.user) return null;

  const service = createServiceClient();
  const { data: roleRows } = await service
    .from('user_roles')
    .select('role')
    .eq('user_id', userData.user.id);

  const roles = (roleRows || []).map((r: { role: IgniteRole }) => r.role);
  const { data: aalData } = await userClient.auth.mfa.getAuthenticatorAssuranceLevel();

  return {
    userId: userData.user.id,
    email: userData.user.email || '',
    roles,
    aal: aalData?.currentLevel || 'aal1',
  };
}

export function hasAnyRole(ctx: AuthContext | null, allowed: IgniteRole[]): boolean {
  if (!ctx) return false;
  return ctx.roles.some((r) => allowed.includes(r));
}
