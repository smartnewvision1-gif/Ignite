import { buildCorsHeaders } from '../_shared/cors.ts';
import { createServiceClient } from '../_shared/auth.ts';

const COVENTRY_POSTCODE_RE = /^CV[1-6]\s*\d[A-Z]{2}$/i;

Deno.serve(async (req) => {
  const cors = buildCorsHeaders(req);
  if (!cors) return new Response(JSON.stringify({ error: 'CORS rejected' }), { status: 403 });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: cors });
  }

  try {
    const body = await req.json();
    const forbiddenFields = ['price', 'amount', 'amountPence', 'totalAmount', 'cardNumber', 'cvc'];
    for (const field of forbiddenFields) {
      if (field in body) {
        return new Response(JSON.stringify({ error: `Disallowed field: ${field}` }), {
          status: 400,
          headers: { ...cors, 'Content-Type': 'application/json' },
        });
      }
    }

    const postcode = String(body.postcode || '').trim().toUpperCase();
    if (!COVENTRY_POSTCODE_RE.test(postcode)) {
      return new Response(
        JSON.stringify({
          error: 'Pick-up is from Coventry postcodes only (CV1–CV6).',
        }),
        { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } }
      );
    }

    const packageId = String(body.packageId || '').trim();
    const service = createServiceClient();
    const { data: pkg } = await service
      .from('lesson_packages')
      .select('*')
      .eq('id', packageId)
      .eq('active', true)
      .maybeSingle();

    if (!pkg) {
      return new Response(JSON.stringify({ error: 'Invalid lesson package' }), {
        status: 400,
        headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }

    const promoCode = String(body.promoCode || '').trim().toUpperCase();
    const promoApplied = Boolean(pkg.promo_eligible && promoCode === 'IGNITE10');
    const discountPence = promoApplied ? Math.round(pkg.base_price_pence * 0.1) : 0;
    const amountPence = pkg.base_price_pence - discountPence;

    const bookingId = `BK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    const { error: insertError } = await service.from('bookings').insert({
      id: bookingId,
      package_id: pkg.id,
      name: String(body.name || '').trim().slice(0, 80),
      email: String(body.email || '').trim().toLowerCase().slice(0, 120),
      phone: String(body.phone || '').trim().slice(0, 24),
      postcode,
      transmission: String(body.transmission || 'Manual'),
      hours: pkg.hours,
      amount_pence: amountPence,
      discount_pence: discountPence,
      promo_code: promoApplied ? 'IGNITE10' : null,
      status: 'pending',
    });

    if (insertError) {
      return new Response(JSON.stringify({ error: 'Failed to store booking record' }), {
        status: 500,
        headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }

    await service.from('audit_logs').insert({
      actor_role: 'customer',
      action: 'booking.created',
      target_ref: bookingId,
      metadata: { packageId: pkg.id, amountPence, postcode },
    });

    return new Response(
      JSON.stringify({
        bookingId,
        packageLabel: pkg.name,
        hours: Number(pkg.hours),
        amountPence,
        discountPence,
        promoApplied,
        status: 'pending',
      }),
      { headers: { ...cors, 'Content-Type': 'application/json' } }
    );
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid booking request' }), {
      status: 400,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }
});
