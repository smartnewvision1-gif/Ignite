import { createServiceClient } from '../_shared/auth.ts';

async function verifyStripeSignature(rawBody: string, header: string, secret: string): Promise<boolean> {
  const parts = Object.fromEntries(
    header.split(',').map((kv) => {
      const [k, v] = kv.split('=');
      return [k?.trim(), v?.trim()];
    })
  );
  const ts = Number(parts.t);
  const sig = parts.v1;
  if (!Number.isFinite(ts) || !sig || Math.abs(Math.floor(Date.now() / 1000) - ts) > 300) {
    return false;
  }

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${ts}.${rawBody}`));
  const expected = Array.from(new Uint8Array(mac))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  }
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET')?.trim();
  const sigHeader = req.headers.get('stripe-signature') || '';
  if (!secret || !sigHeader) {
    return new Response(JSON.stringify({ error: 'Webhook verification unavailable' }), { status: 400 });
  }

  const rawBody = await req.text();
  const valid = await verifyStripeSignature(rawBody, sigHeader, secret);
  if (!valid) {
    return new Response(JSON.stringify({ error: 'Invalid webhook signature' }), { status: 400 });
  }

  const event = JSON.parse(rawBody);
  const service = createServiceClient();
  const { data: existing } = await service
    .from('webhook_events')
    .select('event_id')
    .eq('event_id', event.id)
    .maybeSingle();

  if (existing) {
    return new Response(JSON.stringify({ received: true, duplicate: true }), { status: 200 });
  }

  if (event.type === 'checkout.session.completed') {
    const bookingId = event.data?.object?.metadata?.bookingId;
    const paidTotal = Number(event.data?.object?.amount_total || 0);
    const { data: booking } = await service
      .from('bookings')
      .select('id, amount_pence')
      .eq('id', bookingId)
      .maybeSingle();

    if (!booking || booking.amount_pence !== paidTotal) {
      return new Response(JSON.stringify({ error: 'Amount mismatch or booking not found' }), { status: 400 });
    }

    await service.from('bookings').update({ status: 'paid' }).eq('id', booking.id);
    await service.from('audit_logs').insert({
      actor_role: 'stripe_webhook',
      action: 'booking.paid',
      target_ref: booking.id,
      metadata: { eventId: event.id, paidTotal },
    });
  }

  await service.from('webhook_events').insert({ event_id: event.id, provider: 'stripe' });
  return new Response(JSON.stringify({ received: true }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
