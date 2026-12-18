const GA_ID_REGEX = /^G-[A-Z0-9]{6,14}$/i;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __igniteGaLoadedId?: string;
  }
}

export function isValidGaId(id?: string | null): id is string {
  return Boolean(id && GA_ID_REGEX.test(id.trim()));
}

export function initGoogleAnalytics(measurementId?: string | null): boolean {
  const cleanId = measurementId?.trim().toUpperCase();
  if (!isValidGaId(cleanId)) return false;

  if (window.__igniteGaLoadedId === cleanId && typeof window.gtag === 'function') {
    return true;
  }

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer?.push(args);
  };
  window.gtag('js', new Date());
  window.gtag('config', cleanId, {
    anonymize_ip: true,
    page_path: window.location.pathname + window.location.search,
  });

  if (!document.querySelector(`script[data-ga-id="${cleanId}"]`)) {
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(cleanId)}`;
    script.dataset.gaId = cleanId;
    document.head.appendChild(script);
  }

  window.__igniteGaLoadedId = cleanId;
  return true;
}

export function trackAnalyticsEvent(
  eventName: string,
  params?: Record<string, string | number | boolean>
): void {
  if (typeof window.gtag !== 'function') return;
  window.gtag('event', eventName, params ?? {});
}
