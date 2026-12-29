import type { BankAccountConfig, SiteSettings } from '../src/types';

export const DEFAULT_BUSINESS_EMAIL = 'ignitedrivingacademyy@gmail.com';
export const DEFAULT_LEGAL_TRADING_NAME =
  'Mohammed Farukh Khan trading as Ignite Driving Academy';
export const DEFAULT_BANK_REFERENCE_HINT =
  'Please use your unique payment reference (and full name if space permits) so we can match your transfer to your booking.';

export interface BankDetailsBookingInput {
  id: string;
  paymentReference?: string;
  name: string;
  email: string;
  packageLabel: string;
  transmission: string;
  hours: number;
  postcode: string;
  lessonDate?: string;
  lessonTime?: string;
  amountPence: number;
  isProvisional?: boolean;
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

function resolveBankTransferFields(
  settings: Partial<SiteSettings>,
  bankConfig?: Partial<BankAccountConfig> | null
) {
  const accountName =
    bankConfig?.accountHolderName?.trim() ||
    bankConfig?.businessAccountName?.trim() ||
    settings.bankAccountName?.trim() ||
    DEFAULT_LEGAL_TRADING_NAME;
  const bankName = bankConfig?.bankName?.trim() || settings.bankName?.trim() || '';
  const sortCode = formatUkSortCode(bankConfig?.sortCode || settings.bankSortCode || '');
  const accountNumber = String(bankConfig?.accountNumber || settings.bankAccountNumber || '')
    .replace(/\D/g, '')
    .slice(0, 8);
  const referenceHint =
    bankConfig?.referenceInstructions?.trim() ||
    settings.bankReferenceHint?.trim() ||
    DEFAULT_BANK_REFERENCE_HINT;
  return { accountName, bankName, sortCode, accountNumber, referenceHint };
}

export function buildBankDetailsEmailHtml(params: {
  booking: BankDetailsBookingInput;
  settings: Partial<SiteSettings>;
  bankConfig?: Partial<BankAccountConfig> | null;
}): string {
  const { booking, settings, bankConfig } = params;
  const { accountName, bankName, sortCode, accountNumber, referenceHint } = resolveBankTransferFields(
    settings,
    bankConfig
  );
  const businessEmail = settings.businessEmail?.trim() || DEFAULT_BUSINESS_EMAIL;
  const phone = settings.phoneNumber?.trim() || '0786 66 77 66 7';
  const amountGbp = (Math.max(0, booking.amountPence) / 100).toFixed(2);
  const paymentRef = booking.paymentReference?.trim() || booking.id;
  const slotLine = booking.lessonDate
    ? `${booking.lessonDate}${booking.lessonTime ? ` at ${booking.lessonTime}` : ''}`
    : 'To be confirmed';
  const headingEyebrow = booking.isProvisional
    ? 'Booking Request Received · Faster Payments / Bank Transfer'
    : 'Slot Approved · Faster Payments / Bank Transfer';
  const introLine = booking.isProvisional
    ? 'Thank you for your booking request with Ignite Driving Academy. Your slot is currently <strong>provisional</strong> and is <strong>not confirmed or guaranteed</strong> until full upfront payment arrives and is verified in our business bank account (<strong>£0 transfer fee</strong>):'
    : 'Your driving lesson slot has been approved. Please complete full upfront payment via <strong>Faster Payments / Bank Transfer</strong> using the private bank details below (<strong>£0 fee</strong>). Payment is verified manually in our business bank account before your booking is marked paid:';

  return `<!doctype html>
<html lang="en-GB">
<body style="font-family:system-ui,-apple-system,sans-serif;background:#f0f9ff;padding:24px;color:#0f172a;margin:0;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #bae6fd;border-radius:14px;overflow:hidden;">
    <div style="background:#0a1b4d;color:#ffffff;padding:22px 24px;">
      <p style="margin:0;font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:#fde68a;">${esc(headingEyebrow)}</p>
      <h1 style="margin:6px 0 0;font-size:20px;line-height:1.3;">${esc(DEFAULT_LEGAL_TRADING_NAME)}</h1>
      <p style="margin:4px 0 0;font-size:12px;color:#cbd5e1;">Coventry (CV1–CV6) · ${esc(phone)} · ${esc(businessEmail)}</p>
    </div>
    <div style="padding:24px;font-size:14px;line-height:1.6;">
      <p style="margin-top:0;">Hi <strong>${esc(booking.name)}</strong>,</p>
      <p>${introLine}</p>

      <div style="background:#f0f9ff;border:1px solid #bae6fd;border-radius:10px;padding:16px 18px;margin:18px 0;">
        <p style="margin:0 0 10px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;color:#0369a1;">Private Faster Payments / Bank Transfer Details</p>
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          ${bankName ? `<tr><td style="padding:6px 0;color:#475569;border-bottom:1px solid #e0f2fe;">Bank</td><td style="padding:6px 0;font-weight:600;text-align:right;border-bottom:1px solid #e0f2fe;color:#061133;">${esc(bankName)}</td></tr>` : ''}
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
            <td style="padding:6px 0;color:#475569;border-bottom:1px solid #e0f2fe;">Payment Reference</td>
            <td style="padding:6px 0;font-family:monospace;font-weight:700;text-align:right;border-bottom:1px solid #e0f2fe;color:#061133;">${esc(paymentRef)}</td>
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
          <td style="padding:6px 0;border-bottom:1px solid #e2e8f0;color:#64748b;">Requested Slot</td>
          <td style="padding:6px 0;border-bottom:1px solid #e2e8f0;font-weight:600;text-align:right;">${esc(slotLine)}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;color:#64748b;">Pick-Up Postcode</td>
          <td style="padding:6px 0;text-align:right;">${esc(booking.postcode)} (Coventry CV1–CV6)</td>
        </tr>
      </table>

      <p style="font-size:12px;color:#475569;margin-bottom:8px;">
        Please keep these bank details private and do not forward them. Full payment upfront via Faster Payments / Bank Transfer is required (no instalments or partial deposits). Uploading a receipt alone does not confirm payment — we verify received funds in our business bank account.
      </p>
      <p style="font-size:12px;color:#475569;margin-bottom:0;">
        <strong>24h Cancellation Notice:</strong> Call or WhatsApp ${esc(phone)} at least 24 hours before your lesson start time. <strong>14-Day Cancellation Right:</strong> Refund available on unused lessons within 14 days of purchase. Questions? Reply to ${esc(businessEmail)}.
      </p>
    </div>
  </div>
</body>
</html>`;
}

export async function sendBankDetailsEmail(params: {
  booking: BankDetailsBookingInput;
  settings: Partial<SiteSettings>;
  bankConfig?: Partial<BankAccountConfig> | null;
  force?: boolean;
}): Promise<BankDetailsEmailResult> {
  const { booking, settings, bankConfig, force = false } = params;
  const amountGbp = (Math.max(0, booking.amountPence) / 100).toFixed(2);
  const statusTag = booking.isProvisional ? 'Booking Request Received' : 'Slot Approved';
  const subject = `Ignite Driving Academy — ${statusTag} & Bank Transfer Details (${booking.id} · £${amountGbp})`;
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
      message: 'Auto-email is turned off in Admin (use WhatsApp or Resend button to send manually).',
    };
  }

  const { sortCode, accountNumber } = resolveBankTransferFields(settings, bankConfig);
  if (!sortCode || sortCode.length < 8 || accountNumber.length < 8) {
    return {
      sent: false,
      mode: 'missing_bank_details',
      subject,
      recipientEmail: booking.email,
      message: 'Save your Sort Code (XX-XX-XX) and 8-digit Account Number in Finance → Bank Transfers (or Admin → Private Bank Transfer Details) first.',
    };
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (!resendKey) {
    return {
      sent: false,
      mode: 'missing_api_key',
      subject,
      recipientEmail: booking.email,
      message: 'Booking saved. Add RESEND_API_KEY on the server to enable automatic bank-details emailing, or send via WhatsApp.',
    };
  }

  const fromAddress =
    process.env.RECEIPT_FROM_EMAIL?.trim() || 'bookings@ignitedrivingacademy.com';
  const html = buildBankDetailsEmailHtml({ booking, settings, bankConfig });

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
      message: `Faster Payments / Bank Transfer details automatically emailed to ${booking.email}.`,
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
