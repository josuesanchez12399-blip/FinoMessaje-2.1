export type SinglePermStatus = 'granted' | 'denied' | 'default' | 'unsupported';

export interface AppPermissionsState {
  camera: SinglePermStatus;
  microphone: SinglePermStatus;
  media: SinglePermStatus;
}

export const STORAGE_PERMS_PROMPTED = 'finomessage_perms_prompted_v3';
export const STORAGE_MEDIA_GRANTED = 'finomessage_media_perm_v3';
export const APP_ICON_URL = '/assets/aistudio/.trashed-1800746653-image_324342df_c84958b9.jpg';

interface FinoNativePermissionsBridge {
  getStatus?: () => string;
  requestAll?: () => void;
  request?: (permKey: string) => void;
  openAppSettings?: () => void;
  setSecureScreen?: (enabled: boolean) => void;
  isAndroidNative?: () => boolean;
}

declare global {
  interface Window {
    FinoNativePermissions?: FinoNativePermissionsBridge;
  }
}

export function getNativePermissionsBridge(): FinoNativePermissionsBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = window.FinoNativePermissions;
  if (bridge && typeof bridge.getStatus === 'function') return bridge;
  return null;
}

export function setNativeSecureScreen(enabled: boolean): boolean {
  if (typeof window === 'undefined') return false;
  const bridge = window.FinoNativePermissions;
  if (bridge && typeof bridge.setSecureScreen === 'function') {
    try {
      bridge.setSecureScreen(Boolean(enabled));
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function openNativeAppSettings(): boolean {
  const bridge = getNativePermissionsBridge();
  if (bridge && typeof bridge.openAppSettings === 'function') {
    try {
      bridge.openAppSettings();
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

function readNativePermissionsStatus(): AppPermissionsState | null {
  const bridge = getNativePermissionsBridge();
  if (!bridge?.getStatus) return null;
  try {
    const raw = bridge.getStatus();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AppPermissionsState>;
    const norm = (v: unknown): SinglePermStatus =>
      v === 'granted' || v === 'denied' || v === 'default' || v === 'unsupported' ? v : 'default';
    return {
      camera: norm(parsed.camera),
      microphone: norm(parsed.microphone),
      media: norm(parsed.media),
    };
  } catch {
    return null;
  }
}

export function hasPendingDefaultPermissions(state: AppPermissionsState): boolean {
  return (
    state.camera === 'default' ||
    state.microphone === 'default' ||
    state.media === 'default'
  );
}

export function countGrantedPermissions(state: AppPermissionsState): {
  granted: number;
  total: number;
  denied: number;
  pending: number;
} {
  const vals = [state.camera, state.microphone, state.media];
  const supported = vals.filter((v) => v !== 'unsupported');
  return {
    granted: supported.filter((v) => v === 'granted').length,
    denied: supported.filter((v) => v === 'denied').length,
    pending: supported.filter((v) => v === 'default').length,
    total: supported.length || vals.length,
  };
}

let swRegistration: ServiceWorkerRegistration | null = null;

export async function registerFinoServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  if (swRegistration) return swRegistration;
  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    swRegistration = reg;
    return reg;
  } catch {
    return null;
  }
}

export async function queryPermissionsStatus(): Promise<AppPermissionsState> {
  const native = readNativePermissionsStatus();
  if (native) return native;

  const result: AppPermissionsState = {
    camera: 'default',
    microphone: 'default',
    media: 'default',
  };

  if (typeof window === 'undefined') return result;

  // Camera & Microphone via Permissions API when supported
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    result.camera = 'unsupported';
    result.microphone = 'unsupported';
  } else if (navigator.permissions && navigator.permissions.query) {
    try {
      const cam = await navigator.permissions.query({ name: 'camera' as PermissionName });
      result.camera = cam.state === 'prompt' ? 'default' : (cam.state as SinglePermStatus);
    } catch {
      result.camera = 'default';
    }
    try {
      const mic = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      result.microphone = mic.state === 'prompt' ? 'default' : (mic.state as SinglePermStatus);
    } catch {
      result.microphone = 'default';
    }
  }

  // Media / photos permission (native Android requests READ_MEDIA_IMAGES/VIDEO; web uses picker authorization)
  try {
    const stored = localStorage.getItem(STORAGE_MEDIA_GRANTED);
    if (stored === '1') {
      result.media = 'granted';
    } else if (stored === '0') {
      result.media = 'denied';
    } else {
      result.media = 'default';
    }
  } catch {
    result.media = 'default';
  }

  return result;
}

function waitForNativePermissionResult(timeoutMs = 15000): Promise<AppPermissionsState | null> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (state: AppPermissionsState | null) => {
      if (done) return;
      done = true;
      window.removeEventListener('fino:native-perms-updated', onUpdated);
      window.clearTimeout(timer);
      resolve(state);
    };
    const onUpdated = () => {
      finish(readNativePermissionsStatus());
    };
    const timer = window.setTimeout(() => {
      finish(readNativePermissionsStatus());
    }, timeoutMs);
    window.addEventListener('fino:native-perms-updated', onUpdated);
  });
}

export async function requestAllNativePermissions(): Promise<AppPermissionsState | null> {
  const bridge = getNativePermissionsBridge();
  if (!bridge?.requestAll) return null;
  const pending = waitForNativePermissionResult(25000);
  try {
    bridge.requestAll();
  } catch {
    return readNativePermissionsStatus();
  }
  return pending;
}

async function requestSingleNativePermission(
  key: keyof AppPermissionsState
): Promise<SinglePermStatus | null> {
  const bridge = getNativePermissionsBridge();
  if (!bridge?.request) return null;
  const pending = waitForNativePermissionResult(20000);
  try {
    bridge.request(key);
  } catch {
    return readNativePermissionsStatus()?.[key] ?? null;
  }
  const updated = await pending;
  return updated?.[key] ?? null;
}

export async function requestCameraPermission(): Promise<SinglePermStatus> {
  const nativeRes = await requestSingleNativePermission('camera');
  if (nativeRes) return nativeRes;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return 'unsupported';
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
    });
    stream.getTracks().forEach((t) => t.stop());
    return 'granted';
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    return name === 'NotAllowedError' || name === 'PermissionDeniedError' ? 'denied' : 'default';
  }
}

export async function requestMicPermission(): Promise<SinglePermStatus> {
  const nativeRes = await requestSingleNativePermission('microphone');
  if (nativeRes) return nativeRes;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return 'unsupported';
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    stream.getTracks().forEach((t) => t.stop());
    return 'granted';
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    return name === 'NotAllowedError' || name === 'PermissionDeniedError' ? 'denied' : 'default';
  }
}

export async function requestMediaPermission(): Promise<SinglePermStatus> {
  const nativeRes = await requestSingleNativePermission('media');
  if (nativeRes) {
    try {
      localStorage.setItem(STORAGE_MEDIA_GRANTED, nativeRes === 'granted' ? '1' : '0');
    } catch {
      // ignore
    }
    return nativeRes;
  }

  // Web browsers grant photo/video access per selection via the native file picker
  try {
    localStorage.setItem(STORAGE_MEDIA_GRANTED, '1');
  } catch {
    // ignore
  }
  return 'granted';
}

export async function requestMicAndCameraPermission(): Promise<{
  camera: SinglePermStatus;
  microphone: SinglePermStatus;
}> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return { camera: 'unsupported', microphone: 'unsupported' };
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
    });
    const hasAudio = stream.getAudioTracks().length > 0;
    const hasVideo = stream.getVideoTracks().length > 0;
    stream.getTracks().forEach((t) => t.stop());
    return {
      camera: hasVideo ? 'granted' : 'denied',
      microphone: hasAudio ? 'granted' : 'denied',
    };
  } catch {
    const camera = await requestCameraPermission();
    const microphone = await requestMicPermission();
    return { camera, microphone };
  }
}

export interface BackgroundNotificationOptions {
  title: string;
  body: string;
  tag?: string;
  room?: string;
  icon?: string;
  force?: boolean;
}

/**
 * Displays a notification only if the user already granted browser notifications;
 * never prompts for notification permission.
 */
export async function showBackgroundNotification(opts: BackgroundNotificationOptions): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const isAppHidden = document.hidden || !document.hasFocus();
  if (!opts.force && !isAppHidden) return false;

  const notifOptions: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
    body: opts.body,
    icon: opts.icon || APP_ICON_URL,
    badge: APP_ICON_URL,
    tag: opts.tag || (opts.room ? `fino_msg_${opts.room}` : 'fino_msg'),
    renotify: true,
    vibrate: [120, 60, 120],
    data: { room: opts.room || '' },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = swRegistration || (await navigator.serviceWorker.getRegistration('/')) || (await navigator.serviceWorker.ready);
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(opts.title, notifOptions);
        return true;
      }
    }
  } catch {
    // Fallback to Notification constructor below
  }

  try {
    const n = new Notification(opts.title, notifOptions);
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore
      }
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}
