import { buildCorsHeaders } from '../_shared/cors.ts';
import { createServiceClient } from '../_shared/auth.ts';

Deno.serve(async (req) => {
  const cors = buildCorsHeaders(req);
  if (!cors) return new Response(JSON.stringify({ error: 'CORS rejected' }), { status: 403 });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  const service = createServiceClient();
  const url = new URL(req.url);
  const slug = url.searchParams.get('slug') || 'site_settings';

  const [{ data: cms }, { data: packages }, { data: instructors }] = await Promise.all([
    service
      .from('cms_pages')
      .select('slug, published_content, published_version, published_at')
      .eq('slug', slug)
      .maybeSingle(),
    service
      .from('lesson_packages')
      .select('id, group_name, name, hours, base_price_pence, promo_eligible')
      .eq('active', true)
      .order('hours', { ascending: true }),
    service
      .from('instructors')
      .select('id, name, grade, zones, transmission, vehicle, pass_rate, rating')
      .eq('active', true),
  ]);

  return new Response(
    JSON.stringify({
      cms: cms || null,
      packages: packages || [],
      instructors: instructors || [],
      timezone: 'Europe/London',
    }),
    { headers: { ...cors, 'Content-Type': 'application/json' } }
  );
});
