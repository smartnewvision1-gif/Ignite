import { ACADEMY_ASSETS } from './assets';

export type BrowserPushPermission = 'default' | 'granted' | 'denied' | 'unsupported';

export function getBrowserPushPermission(): BrowserPushPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export async function registerNotificationWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    return await navigator.serviceWorker.register('/sw-notifications.js');
  } catch {
    return null;
  }
}

export async function requestWebPushPermission(): Promise<BrowserPushPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await window.Notification.requestPermission();
    if (result === 'granted') {
      await registerNotificationWorker();
    }
    return result;
  } catch {
    return window.Notification.permission;
  }
}

export async function triggerNativeBrowserNotification(
  title: string,
  body: string,
  tag: string
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (window.Notification.permission !== 'granted') {
    return false;
  }
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration && typeof registration.showNotification === 'function') {
      await registration.showNotification(title, {
        body,
        icon: ACADEMY_ASSETS.crest,
        badge: ACADEMY_ASSETS.crest,
        tag,
      });
      return true;
    }
    new window.Notification(title, {
      body,
      icon: ACADEMY_ASSETS.crest,
      tag,
    });
    return true;
  } catch {
    return false;
  }
}

export function interpolateTemplate(template: string, variables: Record<string, string>): string {
  return Object.entries(variables).reduce(
    (acc, [key, value]) => acc.replaceAll(`{${key}}`, value),
    template
  );
}
