export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface PwaState {
  canNativeInstall: boolean;
  isStandalone: boolean;
  isIos: boolean;
  isAndroid: boolean;
  isMobile: boolean;
}

type PwaListener = (state: PwaState) => void;

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<PwaListener>();

function computeStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
const isIos = /iphone|ipad|ipod/i.test(ua);
const isAndroid = /android/i.test(ua);
const isMobile = isIos || isAndroid || /mobile/i.test(ua);

export function getPwaState(): PwaState {
  return {
    canNativeInstall: deferredPrompt !== null,
    isStandalone: computeStandalone(),
    isIos,
    isAndroid,
    isMobile,
  };
}

function notifyListeners(): void {
  const snapshot = getPwaState();
  listeners.forEach((cb) => cb(snapshot));
}

export function subscribePwaState(cb: PwaListener): () => void {
  listeners.add(cb);
  cb(getPwaState());
  return () => {
    listeners.delete(cb);
  };
}

// Capturar evento nativo de instalación lo más temprano posible
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notifyListeners();
  });
}

export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // Ignorar silenciosamente si el navegador bloquea SW en HTTP local
    });
  });
}

export async function triggerNativeInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPrompt) return 'unavailable';
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  notifyListeners();
  await promptEvent.prompt();
  const choice = await promptEvent.userChoice;
  notifyListeners();
  return choice.outcome;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function requestSystemNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

export async function showSystemNotification(
  title: string,
  body: string,
  tag?: string
): Promise<boolean> {
  if (getNotificationPermission() !== 'granted') return false;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/icons/icon-192.png',
          badge: '/icons/icon-192.png',
          tag: tag || `mototrack-${Date.now()}`,
          renotify: true,
        } as NotificationOptions);
        return true;
      }
    }
    new Notification(title, {
      body,
      icon: '/icons/icon-192.png',
      tag,
    });
    return true;
  } catch {
    return false;
  }
}
