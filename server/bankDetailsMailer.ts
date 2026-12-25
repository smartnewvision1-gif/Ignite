import type { SiteSettings } from '../src/types';

export const DEFAULT_BUSINESS_EMAIL = 'ignitedrivingacademyy@gmail.com';
export const DEFAULT_LEGAL_TRADING_NAME =
  'Mohammed Farukh Khan trading as Ignite Driving Academy';
export const DEFAULT_BANK_REFERENCE_HINT =
  'Please use your full name as the payment reference so we can match your payment to your booking.';

export interface BankDetailsBookingInput {
  id: string;
  name: string;
  email: string;
  packageLabel: string;
  transmission: string;
  hours: number;
  postcode: string;
  lessonDate?: string;
  lessonTime?: string;
  amountPence: number;
}

export interface BankDetailsEmailResult {
  sent: boolean;
  mode: 'resend' | 'missing_api_key' | 'missing_bank_details' | 'disabled' | 'failed';
  subject: string;
  recipientEmail: string;
  message: string;
}

function esc(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatUkSortCode(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 6);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4, 6)}`;
}

export function buildBankDetailsEmailHtml(params: {
  booking: BankDetailsBookingInput;
  settings: Partial<SiteSettings>;
}): string {
  const { booking, settings } = params;
  const accountName =
    settings.bankAccountName?.trim() || DEFAULT_LEGAL_TRADING_NAME;
  const sortCode = formatUkSortCode(settings.bankSortCode || '');
  const accountNumber = String(settings.bankAccountNumber || '').replace(/\D/g, '').slice(0, 8);
  const referenceHint =
    settings.bankReferenceHint?.trim() || DEFAULT_BANK_REFERENCE_HINT;
  const businessEmail = settings.businessEmail?.trim() || DEFAULT_BUSINESS_EMAIL;
  const phone = settings.phoneNumber?.trim() || '0786 66 77 66 7';
  const amountGbp = (Math.max(0, booking.amountPence) / 100).toFixed(2);
  const slotLine = booking.lessonDate
    ? `${booking.lessonDate}${booking.lessonTime ? ` at ${booking.lessonTime}` : ''}`
    : 'To be confirmed';

  return `<!doctype html>
<html lang="en-GB">
<body style="font-family:system-ui,-apple-system,sans-serif;background:#f0f9ff;padding:24px;color:#0f172a;margin:0;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #bae6fd;border-radius:14px;overflow:hidden;">
    <div style="background:#0a1b4d;color:#ffffff;padding:22px 24px;">
      <p style="margin:0;font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:#fde68a;">Slot Confirmed · Secure Payment Instructions</p>
      <h1 style="margin:6px 0 0;font-size:20px;line-height:1.3;">${esc(DEFAULT_LEGAL_TRADING_NAME)}</h1>
      <p style="margin:4px 0 0;font-size:12px;color:#cbd5e1;">Coventry (CV1–CV6) · ${esc(phone)} · ${esc(businessEmail)}</p>
    </div>
    <div style="padding:24px;font-size:14px;line-height:1.6;">
      <p style="margin-top:0;">Hi <strong>${esc(booking.name)}</strong>,</p>
      <p>Great news — your driving lesson slot has been confirmed. Please complete payment in full upfront using the private bank transfer details below (<strong>£0 fee</strong>):</p>

      <div style="background:#f0f9ff;border:1px solid #bae6fd;border-radius:10px;padding:16px 18px;margin:18px 0;">
        <p style="margin:0 0 10px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;color:#0369a1;">Private Bank Transfer Details</p>
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          <tr>
            <td style="padding:6px 0;color:#475569;border-bottom:1px solid #e0f2fe;">Account Name</td>
            <td style="padding:6px 0;font-weight:700;text-align:right;border-bottom:1px solid #e0f2fe;color:#061133;">${esc(accountName)}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;color:#475569;border-bottom:1px solid #e0f2fe;">Sort Code</td>
            <td style="padding:6px 0;font-family:monospace;font-weight:700;font-size:15px;text-align:right;border-bottom:1px solid #e0f2fe;color:#061133;">${esc(sortCode)}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;color:#475569;border-bottom:1px solid #e0f2fe;">Account Number</td>
            <td style="padding:6px 0;font-family:monospace;font-weight:700;font-size:15px;text-align:right;border-bottom:1px solid #e0f2fe;color:#061133;">${esc(accountNumber)}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;color:#475569;border-bottom:1px solid #e0f2fe;">Amount to Transfer</td>
            <td style="padding:6px 0;font-family:monospace;font-weight:800;font-size:16px;text-align:right;border-bottom:1px solid #e0f2fe;color:#1b43b8;">£${esc(amountGbp)}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;color:#475569;">Booking Reference</td>
            <td style="padding:6px 0;font-family:monospace;font-weight:700;text-align:right;color:#061133;">${esc(booking.id)}</td>
          </tr>
        </table>
        <p style="margin:12px 0 0;font-size:12px;color:#0f172a;"><strong>Payment Reference Instructions:</strong> ${esc(referenceHint)}</p>
      </div>

      <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:13px;">
        <tr>
          <td style="padding:6px 0;border-bottom:1px solid #e2e8f0;color:#64748b;">Course / Lesson</td>
          <td style="padding:6px 0;border-bottom:1px solid #e2e8f0;font-weight:600;text-align:right;">${esc(booking.packageLabel)} (${esc(booking.transmission)}, ${booking.hours}h)</td>
        </tr>
        <tr>
          <td style="padding:6px 0;border-bottom:1px solid #e2e8f0;color:#64748b;">Slot Date &amp; Time</td>
          <td style="padding:6px 0;border-bottom:1px solid #e2e8f0;font-weight:600;text-align:right;">${esc(slotLine)}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;color:#64748b;">Pick-Up Postcode</td>
          <td style="padding:6px 0;text-align:right;">${esc(booking.postcode)} (Coventry CV1–CV6)</td>
        </tr>
      </table>

      <p style="font-size:12px;color:#475569;margin-bottom:8px;">
        Please keep these bank details private and do not forward them. Your booking is fully secured once your transfer is received.
      </p>
      <p style="font-size:12px;color:#475569;margin-bottom:0;">
        <strong>24h Cancellation Notice:</strong> Call or WhatsApp ${esc(phone)} at least 24 hours before your lesson start time. <strong>14-Day Cancellation Right:</strong> Refund available on unused lessons within 14 days of purchase. Questions or complaints? Reply to ${esc(businessEmail)}.
      </p>
    </div>
  </div>
</body>
</html>`;
}

export async function sendBankDetailsEmail(params: {
  booking: BankDetailsBookingInput;
  settings: Partial<SiteSettings>;
  force?: boolean;
}): Promise<BankDetailsEmailResult> {
  const { booking, settings, force = false } = params;
  const amountGbp = (Math.max(0, booking.amountPence) / 100).toFixed(2);
  const subject = `Ignite Driving Academy — Slot Confirmed & Bank Transfer Details (${booking.id} · £${amountGbp})`;
  const businessEmail = settings.businessEmail?.trim() || DEFAULT_BUSINESS_EMAIL;

  if (!force && settings.bankTransferEnabled === false) {
    return {
      sent: false,
      mode: 'disabled',
      subject,
      recipientEmail: booking.email,
      message: 'Bank transfer option is currently turned off in Admin.',
    };
  }
  if (!force && settings.autoSendBankDetailsOnConfirm === false) {
    return {
      sent: false,
      mode: 'disabled',
      subject,
      recipientEmail: booking.email,
      message: 'Auto-email on confirm is turned off in Admin (use WhatsApp or Resend button to send manually).',
    };
  }

  const sortCode = formatUkSortCode(settings.bankSortCode || '');
  const accountNumber = String(settings.bankAccountNumber || '').replace(/\D/g, '').slice(0, 8);
  if (!sortCode || sortCode.length < 8 || accountNumber.length < 8) {
    return {
      sent: false,
      mode: 'missing_bank_details',
      subject,
      recipientEmail: booking.email,
      message: 'Save your Sort Code (XX-XX-XX) and 8-digit Account Number in Admin → Private Bank Transfer Details first.',
    };
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (!resendKey) {
    return {
      sent: false,
      mode: 'missing_api_key',
      subject,
      recipientEmail: booking.email,
      message: 'Booking confirmed. Add RESEND_API_KEY on the server to enable automatic emailing, or tap WhatsApp Bank to send now.',
    };
  }

  const fromAddress =
    process.env.RECEIPT_FROM_EMAIL?.trim() || 'bookings@ignitedrivingacademy.com';
  const html = buildBankDetailsEmailHtml({ booking, settings });

  try {
    const mailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddress,
        reply_to: businessEmail,
        to: [booking.email],
        subject,
        html,
      }),
    });
    if (!mailRes.ok) {
      const errBody = await mailRes.text().catch(() => '');
      return {
        sent: false,
        mode: 'failed',
        subject,
        recipientEmail: booking.email,
        message: `Email provider returned ${mailRes.status}. ${errBody.slice(0, 120) || 'Please send via WhatsApp as backup.'}`,
      };
    }
    return {
      sent: true,
      mode: 'resend',
      subject,
      recipientEmail: booking.email,
      message: `Bank transfer details automatically emailed to ${booking.email}.`,
    };
  } catch {
    return {
      sent: false,
      mode: 'failed',
      subject,
      recipientEmail: booking.email,
      message: 'Could not reach email service. Please send bank details via WhatsApp as backup.',
    };
  }
}
