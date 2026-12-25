export const STRIPE_FEE_PCT = 0.015;
export const STRIPE_FEE_FIXED_PENCE = 20;
export const STRIPE_FEE_LABEL = '1.5% + 20p';
export const DEFAULT_ADMIN_COPY_EMAIL = 'ignitedrivingacademyy@gmail.com';

export type CheckoutPaymentMethod = 'bank_or_direct' | 'stripe_checkout';

export interface PaymentBreakdown {
  paymentMethod: CheckoutPaymentMethod;
  subtotalPence: number;
  /** Always 0 under UK-compliant all-inclusive consumer pricing (no card surcharge). */
  cardFeePence: number;
  totalPence: number;
  subtotalGbp: number;
  cardFeeGbp: number;
  totalGbp: number;
  /** Internal academy-absorbed processing fee (not added to learner total). */
  estimatedStripeFeePence: number;
  estimatedStripeFeeGbp: number;
  /** Internal net payout retained by Ignite after Stripe fee. */
  estimatedNetPence: number;
  estimatedNetGbp: number;
}

export interface StripeFeeExampleRow {
  label: string;
  amountGbp: number;
  feeGbp: number;
  netGbp: number;
  highlight?: boolean;
}

/**
 * Latest Stripe Standard UK Card / Payment Link fee (Visa & Mastercard):
 * 1.5% + 20p per successful transaction, calculated in integer pence.
 * Used for INTERNAL academy payout/margin tracking only (not surcharged to consumer cards).
 */
export function calculateStripeCardFeePence(grossPence: number): number {
  const safePence = Math.max(0, Math.round(Number.isFinite(grossPence) ? grossPence : 0));
  if (safePence <= 0) return 0;
  return Math.round(safePence * STRIPE_FEE_PCT) + STRIPE_FEE_FIXED_PENCE;
}

/**
 * UK-compliant all-inclusive pricing breakdown:
 * - Learner always pays the exact advertised price (£0.00 surcharge on consumer cards).
 * - Internal fields track the Stripe fee absorbed by the academy and net payout.
 */
export function calculatePaymentBreakdown(
  subtotalPence: number,
  paymentMethod: CheckoutPaymentMethod
): PaymentBreakdown {
  const safeSubtotalPence = Math.max(0, Math.round(Number.isFinite(subtotalPence) ? subtotalPence : 0));
  const estimatedStripeFeePence =
    paymentMethod === 'stripe_checkout' ? calculateStripeCardFeePence(safeSubtotalPence) : 0;
  const estimatedNetPence = Math.max(0, safeSubtotalPence - estimatedStripeFeePence);
  return {
    paymentMethod,
    subtotalPence: safeSubtotalPence,
    cardFeePence: 0,
    totalPence: safeSubtotalPence,
    subtotalGbp: Number((safeSubtotalPence / 100).toFixed(2)),
    cardFeeGbp: 0,
    totalGbp: Number((safeSubtotalPence / 100).toFixed(2)),
    estimatedStripeFeePence,
    estimatedStripeFeeGbp: Number((estimatedStripeFeePence / 100).toFixed(2)),
    estimatedNetPence,
    estimatedNetGbp: Number((estimatedNetPence / 100).toFixed(2)),
  };
}

export function formatMoneyGbp(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `£${safe.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function getStripeFeeExampleRow(label: string, amountGbp: number, highlight = false): StripeFeeExampleRow {
  const breakdown = calculatePaymentBreakdown(Math.round(amountGbp * 100), 'stripe_checkout');
  return {
    label,
    amountGbp: breakdown.subtotalGbp,
    feeGbp: breakdown.estimatedStripeFeeGbp,
    netGbp: breakdown.estimatedNetGbp,
    highlight,
  };
}

export const STRIPE_FEE_EXAMPLES: StripeFeeExampleRow[] = [
  getStripeFeeExampleRow('1-hour manual lesson', 36),
  getStripeFeeExampleRow('1.5-hour manual lesson', 54),
  getStripeFeeExampleRow('2-hour manual lesson', 68),
  getStripeFeeExampleRow('Test day hire (2.5h)', 82),
  getStripeFeeExampleRow('5-hour manual block', 170),
  getStripeFeeExampleRow('10-hour manual block', 330, true),
  getStripeFeeExampleRow('20-hour manual block', 640),
  getStripeFeeExampleRow('10-hour intensive course', 500),
  getStripeFeeExampleRow('20-hour intensive course', 900, true),
  getStripeFeeExampleRow('30-hour intensive course', 1300),
  getStripeFeeExampleRow('40-hour intensive course', 1700),
];

export interface AdminReceiptCopyInput {
  id: string;
  studentName: string;
  email: string;
  phone: string;
  postcode: string;
  pickupAddress?: string;
  transmission: string;
  packageLabel: string;
  hours: number;
  lessonDate: string;
  lessonTime?: string;
  basePrice: number;
  discountAmount: number;
  subtotalAmount?: number;
  cardFeeAmount?: number;
  totalAmount: number;
  paymentMethod: CheckoutPaymentMethod;
  status: string;
  createdAt?: string;
}

/**
 * Formats an internal admin copy including the all-inclusive total paid by the learner,
 * plus Ignite's internal Stripe fee absorbed and estimated net payout.
 */
export function formatAdminCopyText(
  receipt: AdminReceiptCopyInput,
  academyPhone: string,
  includeInternalFees = true
): string {
  const grossPence = Math.round(Math.max(0, receipt.totalAmount) * 100);
  const internal = calculatePaymentBreakdown(grossPence, receipt.paymentMethod);
  const methodLabel =
    receipt.paymentMethod === 'stripe_checkout'
      ? 'Stripe (Standard UK Cards / Payment Links — £0 surcharge to learner)'
      : 'Bank Transfer (Faster Payments / BACS — £0 fee)';
  const lines = [
    `MOHAMMED FARUKH KHAN TRADING AS IGNITE DRIVING ACADEMY`,
    `${includeInternalFees ? 'ADMIN BOOKING & PAYOUT COPY' : 'BOOKING CONFIRMATION & RECEIPT COPY'}`,
    `Reference: ${receipt.id}`,
    `Status: ${receipt.status.toUpperCase()}`,
    `Created: ${receipt.createdAt || new Date().toLocaleDateString('en-GB')}`,
    ``,
    `LEARNER DETAILS`,
    `Name: ${receipt.studentName}`,
    `Email: ${receipt.email}`,
    `Phone: ${receipt.phone}`,
    `Pick-up: ${receipt.pickupAddress ? `${receipt.pickupAddress}, ` : ''}${receipt.postcode}`,
    `Course: ${receipt.packageLabel} (${receipt.hours}h · ${receipt.transmission})`,
    `Requested slot: ${receipt.lessonDate}${receipt.lessonTime ? ` at ${receipt.lessonTime}` : ''}`,
    ``,
    `PAYMENT DETAILS (ALL-INCLUSIVE · £0 CARD SURCHARGE)`,
    `Payment method: ${methodLabel}`,
    `Lesson / course fee: ${formatMoneyGbp(receipt.basePrice)}`,
    ...(receipt.discountAmount > 0 ? [`Student discount: -${formatMoneyGbp(receipt.discountAmount)}`] : []),
    `Card surcharge charged to learner: £0.00`,
    `TOTAL TO BE PAID: ${formatMoneyGbp(receipt.totalAmount)}`,
    ...(includeInternalFees
      ? [
          ``,
          `INTERNAL PAYOUT SUMMARY (ADMIN ONLY)`,
          receipt.paymentMethod === 'stripe_checkout'
            ? `Estimated Stripe fee absorbed (${STRIPE_FEE_LABEL}): -${formatMoneyGbp(internal.estimatedStripeFeeGbp)}`
            : `Bank transfer processing fee: £0.00`,
          `ESTIMATED NET PAYOUT TO IGNITE: ${formatMoneyGbp(internal.estimatedNetGbp)}`,
        ]
      : []),
    ``,
    `Academy phone: ${academyPhone}`,
  ];
  return lines.join('\n');
}
