import { buildCorsHeaders } from '../_shared/cors.ts';
import { authenticateRequest, createServiceClient, hasAnyRole } from '../_shared/auth.ts';

Deno.serve(async (req) => {
  const cors = buildCorsHeaders(req);
  if (!cors) return new Response(JSON.stringify({ error: 'CORS rejected' }), { status: 403 });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  const ctx = await authenticateRequest(req);
  if (!ctx) {
    return new Response(JSON.stringify({ error: 'Authentication required' }), { status: 401, headers: cors });
  }

  const { objectPath } = await req.json();
  const service = createServiceClient();

  const { data: asset } = await service
    .from('media_assets')
    .select('bucket, object_path, owner_user_id')
    .eq('object_path', objectPath)
    .maybeSingle();

  if (!asset) {
    return new Response(JSON.stringify({ error: 'Media asset not found' }), { status: 404, headers: cors });
  }

  const permitted = hasAnyRole(ctx, ['owner', 'admin', 'instructor']) || asset.owner_user_id === ctx.userId;
  if (!permitted) {
    return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403, headers: cors });
  }

  const { data: signed, error } = await service.storage
    .from(asset.bucket)
    .createSignedUrl(asset.object_path, 300);

  if (error || !signed) {
    return new Response(JSON.stringify({ error: 'Failed to sign URL' }), { status: 500, headers: cors });
  }

  return new Response(JSON.stringify({ signedUrl: signed.signedUrl, expiresInSeconds: 300 }), {
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
});
