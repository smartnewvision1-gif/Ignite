export function sanitizeInput(value: string, maxLength = 240): string {
  return value
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+\s*=/gi, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .slice(0, maxLength);
}

export function sanitizeEmail(value: string): string {
  return sanitizeInput(value, 120).trim().toLowerCase();
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

export function isValidUkPostcode(value: string): boolean {
  const normalized = value.trim().toUpperCase();
  return /^[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}$/.test(normalized) || /^[A-Z]{1,2}\d[A-Z\d]?$/.test(normalized);
}

export function isCoventryPostcode(value: string): boolean {
  const normalized = value.trim().toUpperCase();
  return /^CV[1-6](\s?\d[A-Z]{2})?$/.test(normalized);
}

export function isValidUkProvisional(value: string): boolean {
  return /^[A-Z9]{5}\d[0156]\d([0][1-9]|[12]\d|3[01])\d[A-Z9]{2}\d[A-Z]{2}$/.test(
    value.replace(/\s+/g, '').toUpperCase()
  );
}

export function sanitizeUrl(value: string, fallback: string): string {
  const trimmed = value.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const lines = [
    headers.map((h) => escapeCsvCell(h)).join(','),
    ...rows.map((r) => r.map((cell) => escapeCsvCell(cell)).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function luhnValidate(cardNumber: string): boolean {
  const digits = cardNumber.replace(/\D/g, '');
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

export function formatCardNumber(value: string): string {
  return value
    .replace(/\D/g, '')
    .slice(0, 16)
    .replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function formatExpiry(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  if (digits.length >= 3) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }
  return digits;
}

export function calculateUkPayroll(gross: number): {
  gross: number;
  payeTax: number;
  nationalInsurance: number;
  netPay: number;
} {
  // UK 2026/27 standard monthly thresholds (£1,048 personal allowance & primary NI threshold)
  const monthlyAllowance = 1048;
  const higherRateThreshold = 4189;
  let payeTax = 0;
  if (gross > monthlyAllowance) {
    const basicBand = Math.min(gross, higherRateThreshold) - monthlyAllowance;
    payeTax += basicBand * 0.2;
    if (gross > higherRateThreshold) {
      payeTax += (gross - higherRateThreshold) * 0.4;
    }
  }
  let nationalInsurance = 0;
  if (gross > monthlyAllowance) {
    const mainNiBand = Math.min(gross, higherRateThreshold) - monthlyAllowance;
    nationalInsurance += mainNiBand * 0.08;
    if (gross > higherRateThreshold) {
      nationalInsurance += (gross - higherRateThreshold) * 0.02;
    }
  }
  const roundedTax = Number(payeTax.toFixed(2));
  const roundedNi = Number(nationalInsurance.toFixed(2));
  return {
    gross: Number(gross.toFixed(2)),
    payeTax: roundedTax,
    nationalInsurance: roundedNi,
    netPay: Number((gross - roundedTax - roundedNi).toFixed(2)),
  };
}
