import { buildCorsHeaders } from '../_shared/cors.ts';
import { authenticateRequest, createServiceClient, hasAnyRole } from '../_shared/auth.ts';

Deno.serve(async (req) => {
  const cors = buildCorsHeaders(req);
  if (!cors) return new Response(JSON.stringify({ error: 'CORS rejected' }), { status: 403 });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  const ctx = await authenticateRequest(req);
  if (!hasAnyRole(ctx, ['owner', 'admin'])) {
    return new Response(JSON.stringify({ error: 'Owner or admin role required' }), {
      status: 403,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const service = createServiceClient();
  const body = await req.json();
  const slug = String(body.slug || 'site_settings');
  const action = String(body.action || 'save_draft');

  if (action === 'save_draft') {
    await service.from('cms_pages').upsert({
      slug,
      draft_content: body.content,
      published_content: body.fallbackPublished || body.content,
      updated_by: ctx!.userId,
      updated_at: new Date().toISOString(),
    });
    return new Response(JSON.stringify({ ok: true, status: 'draft_saved' }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  if (action === 'publish') {
    const { data: current } = await service.from('cms_pages').select('*').eq('slug', slug).single();
    const nextVersion = (current?.published_version || 0) + 1;
    const snapshot = body.content || current?.draft_content;

    await service
      .from('cms_pages')
      .update({
        draft_content: snapshot,
        published_content: snapshot,
        published_version: nextVersion,
        published_at: new Date().toISOString(),
        updated_by: ctx!.userId,
      })
      .eq('slug', slug);

    await service.from('cms_revisions').insert({
      slug,
      version: nextVersion,
      snapshot,
      published_by: ctx!.userId,
      note: String(body.note || `Published v${nextVersion}`),
    });

    await service.from('audit_logs').insert({
      actor_user_id: ctx!.userId,
      actor_role: ctx!.roles[0] || 'owner',
      action: 'cms.published',
      target_ref: `${slug}@v${nextVersion}`,
    });

    return new Response(JSON.stringify({ ok: true, version: nextVersion }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  return new Response(JSON.stringify({ error: 'Unsupported action' }), {
    status: 400,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
});
