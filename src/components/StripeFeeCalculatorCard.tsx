import React, { useState } from 'react';
import { Calculator, CreditCard, Landmark, ChevronDown, ChevronUp, ShieldCheck } from 'lucide-react';
import {
  STRIPE_FEE_EXAMPLES,
  STRIPE_FEE_LABEL,
  calculatePaymentBreakdown,
  formatMoneyGbp,
} from '../lib/stripeFees';

const QUICK_PRESETS = [
  { label: '£36 (1h)', value: '36' },
  { label: '£68 (2h)', value: '68' },
  { label: '£170 (5h)', value: '170' },
  { label: '£330 (10h)', value: '330' },
  { label: '£640 (20h)', value: '640' },
  { label: '£900 (20h Int.)', value: '900' },
];

/**
 * Private Admin-only Stripe Fee & Net Payout Calculator.
 * Learners are charged ONE all-inclusive price (£0 card surcharge under UK law);
 * this tool helps Ignite track the Stripe fee absorbed and net payout retained.
 */
export function StripeFeeCalculatorCard() {
  const [amountInput, setAmountInput] = useState('330');
  const [showFullTable, setShowFullTable] = useState(false);

  const parsedNum = Number(amountInput.replace(/[^0-9.]/g, ''));
  const validAmount = Number.isFinite(parsedNum) && parsedNum > 0 ? Math.min(parsedNum, 10000) : 0;
  const grossPence = Math.round(validAmount * 100);
  const stripeBreakdown = calculatePaymentBreakdown(grossPence, 'stripe_checkout');

  return (
    <div
      id="admin-stripe-fee-calculator"
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-[#1B43B8] inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Admin Only · Internal Stripe Fee &amp; Net Payout Calculator
          </p>
          <h3 className="text-base font-bold text-slate-900">
            UK-Compliant Single Price (£0 surcharge to learners)
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Learners always pay the exact advertised price with no card surcharge. Use this private calculator to see what Stripe deducts (<strong className="font-mono">{STRIPE_FEE_LABEL}</strong>) and your exact net payout compared to Bank Transfer (0% fee).
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 shrink-0 text-xs">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
            <p className="font-semibold text-emerald-950 inline-flex items-center gap-1">
              <Landmark className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              Bank Transfer
            </p>
            <p className="font-mono text-emerald-800 font-semibold">£0.00 deducted</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="font-semibold text-slate-900 inline-flex items-center gap-1">
              <CreditCard className="w-3.5 h-3.5 text-[#1B43B8]" aria-hidden="true" />
              Stripe UK Cards
            </p>
            <p className="font-mono text-[#0E2469] font-semibold">{STRIPE_FEE_LABEL} cost</p>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-[#F7F8FB] p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <div className="lg:col-span-6 space-y-2.5">
          <label
            htmlFor="admin-stripe-fee-input"
            className="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5"
          >
            <Calculator className="w-3.5 h-3.5 text-[#1B43B8]" aria-hidden="true" />
            Lesson or package price paid by learner (£)
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm font-bold text-slate-500">
              £
            </span>
            <input
              id="admin-stripe-fee-input"
              type="text"
              inputMode="decimal"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value.replace(/[^0-9.]/g, '').slice(0, 8))}
              placeholder="330.00"
              className="w-full pl-7 pr-3 py-2 font-mono text-base font-bold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1B43B8]"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                onClick={() => setAmountInput(preset.value)}
                className={`px-2 py-1 text-[11px] font-mono font-semibold rounded border transition-colors ${
                  amountInput === preset.value
                    ? 'bg-[#0A1B4D] text-white border-[#0A1B4D]'
                    : 'bg-white text-slate-700 border-slate-300 hover:border-[#1B43B8] hover:text-[#1B43B8]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 rounded-lg border border-slate-200 bg-white p-3.5 space-y-1.5 text-xs sm:text-sm">
          <div className="flex justify-between text-slate-700">
            <span>Paid by learner (all-inclusive)</span>
            <span className="font-mono font-semibold tabular-nums">
              {formatMoneyGbp(stripeBreakdown.totalGbp)}
            </span>
          </div>
          <div className="flex justify-between text-emerald-800">
            <span>Net payout via Bank Transfer (0%)</span>
            <span className="font-mono font-semibold tabular-nums">
              {formatMoneyGbp(stripeBreakdown.totalGbp)}
            </span>
          </div>
          <div className="flex justify-between text-rose-700">
            <span>Stripe fee absorbed ({STRIPE_FEE_LABEL})</span>
            <span className="font-mono font-semibold tabular-nums">
              −{formatMoneyGbp(stripeBreakdown.estimatedStripeFeeGbp)}
            </span>
          </div>
          <div className="pt-2 border-t border-slate-200 flex justify-between items-baseline">
            <span className="font-bold text-slate-900">Net payout via Stripe</span>
            <span className="font-mono text-lg font-extrabold text-[#061133] tabular-nums">
              {formatMoneyGbp(stripeBreakdown.estimatedNetGbp)}
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Example: £36 → −£0.74 (£35.26 net) · £330 → −£5.15 (£324.85 net) · £900 → −£13.70 (£886.30 net).
          </p>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowFullTable((prev) => !prev)}
          className="w-full px-3.5 py-2.5 bg-slate-50 flex items-center justify-between gap-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors"
        >
          <span>All Lesson &amp; Package Net Payout Table (Internal · {STRIPE_FEE_LABEL})</span>
          {showFullTable ? (
            <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
          )}
        </button>

        {showFullTable && (
          <div className="overflow-x-auto border-t border-slate-200">
            <table className="w-full text-left text-xs min-w-[460px]">
              <thead className="bg-white border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 px-3.5 font-semibold">Lesson / Package</th>
                  <th className="py-2 px-3 font-semibold text-right">Learner Pays</th>
                  <th className="py-2 px-3 font-semibold text-right">Stripe Fee ({STRIPE_FEE_LABEL})</th>
                  <th className="py-2 px-3.5 font-semibold text-right">Net Payout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {STRIPE_FEE_EXAMPLES.map((row) => (
                  <tr
                    key={`${row.label}-${row.amountGbp}`}
                    className={row.highlight ? 'bg-[#FFFDF5]' : 'hover:bg-slate-50/70'}
                  >
                    <td className="py-2 px-3.5 font-medium text-slate-900">{row.label}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800">
                      {formatMoneyGbp(row.amountGbp)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-rose-700">
                      −{formatMoneyGbp(row.feeGbp)}
                    </td>
                    <td className="py-2 px-3.5 text-right font-mono tabular-nums font-bold text-emerald-800">
                      {formatMoneyGbp(row.netGbp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
