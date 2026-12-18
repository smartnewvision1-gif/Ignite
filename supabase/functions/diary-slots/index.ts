import { buildCorsHeaders } from '../_shared/cors.ts';
import { authenticateRequest, createServiceClient, hasAnyRole } from '../_shared/auth.ts';

Deno.serve(async (req) => {
  const cors = buildCorsHeaders(req);
  if (!cors) return new Response(JSON.stringify({ error: 'CORS rejected' }), { status: 403 });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  const ctx = await authenticateRequest(req);
  if (!ctx) {
    return new Response(JSON.stringify({ error: 'Authentication required' }), {
      status: 401,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const service = createServiceClient();
  const body = await req.json();

  if (req.method === 'POST') {
    if (!hasAnyRole(ctx, ['owner', 'admin', 'instructor'])) {
      return new Response(JSON.stringify({ error: 'Staff role required' }), { status: 403, headers: cors });
    }
    const { data, error } = await service
      .from('appointments')
      .insert({
        instructor_id: body.instructorId,
        learner_id: body.learnerId,
        start_at: body.startAt,
        end_at: body.endAt,
        pickup_address: body.pickupAddress,
        pickup_postcode: body.postcode,
        transmission: body.transmission,
        focus_topic: body.focusTopic || 'Structured DVSA coaching',
      })
      .select()
      .single();

    if (error) {
      const status = error.code === '23P01' ? 409 : 400;
      const msg =
        error.code === '23P01'
          ? 'Slot conflict: instructor already booked in this time range.'
          : error.message;
      return new Response(JSON.stringify({ error: msg }), {
        status,
        headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ appointment: data }), {
      status: 201,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  if (req.method === 'PATCH' && body.action === 'cancel') {
    const { data: appt } = await service
      .from('appointments')
      .select('id, start_at, learner_id')
      .eq('id', body.appointmentId)
      .single();

    if (!appt) {
      return new Response(JSON.stringify({ error: 'Appointment not found' }), { status: 404, headers: cors });
    }

    const hoursNotice = (new Date(appt.start_at).getTime() - Date.now()) / 3_600_000;
    const outcome =
      body.genuineEmergency
        ? 'emergency_waived'
        : hoursNotice >= 24
          ? 'refund_or_credit'
          : 'charge_justified_loss';

    await service
      .from('appointments')
      .update({
        status: 'cancelled',
        cancelled_at: new Date().toISOString(),
        cancellation_notice_hours: Number(hoursNotice.toFixed(2)),
        cancellation_outcome: outcome,
      })
      .eq('id', appt.id);

    return new Response(JSON.stringify({ cancelled: true, hoursNotice, outcome }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: cors });
});
