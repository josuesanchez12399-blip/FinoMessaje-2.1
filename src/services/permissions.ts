export type SinglePermStatus = 'granted' | 'denied' | 'default' | 'unsupported';

export interface AppPermissionsState {
  notifications: SinglePermStatus;
  microphone: SinglePermStatus;
  camera: SinglePermStatus;
  nearby: SinglePermStatus;
}

export const STORAGE_PERMS_PROMPTED = 'finomessage_perms_prompted_v2';
export const STORAGE_NEARBY_GRANTED = 'finomessage_nearby_perm_v2';
export const APP_ICON_URL = '/assets/aistudio/.trashed-1800746653-image_324342df_c84958b9.jpg';

interface FinoNativePermissionsBridge {
  getStatus?: () => string;
  requestAll?: () => void;
  request?: (permKey: string) => void;
  openAppSettings?: () => void;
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
      notifications: norm(parsed.notifications),
      microphone: norm(parsed.microphone),
      camera: norm(parsed.camera),
      nearby: norm(parsed.nearby),
    };
  } catch {
    return null;
  }
}

export function hasPendingDefaultPermissions(state: AppPermissionsState): boolean {
  return (
    state.notifications === 'default' ||
    state.microphone === 'default' ||
    state.camera === 'default' ||
    state.nearby === 'default'
  );
}

export function countGrantedPermissions(state: AppPermissionsState): {
  granted: number;
  total: number;
  denied: number;
  pending: number;
} {
  const vals = [state.notifications, state.microphone, state.camera, state.nearby];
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
    notifications: 'unsupported',
    microphone: 'default',
    camera: 'default',
    nearby: 'default',
  };

  if (typeof window === 'undefined') return result;

  // Notifications
  if ('Notification' in window) {
    result.notifications = Notification.permission as SinglePermStatus;
  } else {
    result.notifications = 'unsupported';
  }

  // Microphone & Camera via Permissions API when supported
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    result.microphone = 'unsupported';
    result.camera = 'unsupported';
  } else if (navigator.permissions && navigator.permissions.query) {
    try {
      const mic = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      result.microphone = mic.state === 'prompt' ? 'default' : (mic.state as SinglePermStatus);
    } catch {
      result.microphone = 'default';
    }
    try {
      const cam = await navigator.permissions.query({ name: 'camera' as PermissionName });
      result.camera = cam.state === 'prompt' ? 'default' : (cam.state as SinglePermStatus);
    } catch {
      result.camera = 'default';
    }
  }

  // Nearby devices (Location is required by Android/browsers for Wi-Fi / BLE discovery)
  try {
    if (localStorage.getItem(STORAGE_NEARBY_GRANTED) === '1') {
      result.nearby = 'granted';
    } else if (localStorage.getItem(STORAGE_NEARBY_GRANTED) === '0') {
      result.nearby = 'denied';
    }
    if (navigator.geolocation && navigator.permissions && navigator.permissions.query) {
      const geo = await navigator.permissions.query({ name: 'geolocation' });
      if (geo.state === 'granted') {
        result.nearby = 'granted';
      } else if (geo.state === 'denied') {
        result.nearby = 'denied';
      } else if (result.nearby !== 'granted') {
        result.nearby = 'default';
      }
    } else if (!navigator.geolocation && result.nearby === 'default') {
      result.nearby = 'unsupported';
    }
  } catch {
    if (!navigator.geolocation) result.nearby = 'unsupported';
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

async function requestSingleNativePermission(key: keyof AppPermissionsState): Promise<SinglePermStatus | null> {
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

export async function requestNotificationPermission(): Promise<SinglePermStatus> {
  const nativeRes = await requestSingleNativePermission('notifications');
  if (nativeRes) return nativeRes;

  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  try {
    await registerFinoServiceWorker();
    const res = await Notification.requestPermission();
    return res as SinglePermStatus;
  } catch {
    return Notification.permission as SinglePermStatus;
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

export async function requestMicAndCameraPermission(): Promise<{
  microphone: SinglePermStatus;
  camera: SinglePermStatus;
}> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return { microphone: 'unsupported', camera: 'unsupported' };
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
      microphone: hasAudio ? 'granted' : 'denied',
      camera: hasVideo ? 'granted' : 'denied',
    };
  } catch {
    // Try individually in case only one device exists or one permission was blocked
    const mic = await requestMicPermission();
    const cam = await requestCameraPermission();
    return { microphone: mic, camera: cam };
  }
}

function requestGeolocationPermission(): Promise<SinglePermStatus> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve('unsupported');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      () => {
        try {
          localStorage.setItem(STORAGE_NEARBY_GRANTED, '1');
        } catch {
          // ignore
        }
        resolve('granted');
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          try {
            localStorage.setItem(STORAGE_NEARBY_GRANTED, '0');
          } catch {
            // ignore
          }
          resolve('denied');
          return;
        }
        // Position unavailable/timeout still means user granted permission or prompt resolved
        resolve('granted');
      },
      { enableHighAccuracy: false, timeout: 7000, maximumAge: 60000 }
    );
  });
}

export async function requestNearbyPermission(openBluetoothPicker = false): Promise<SinglePermStatus> {
  const nativeRes = await requestSingleNativePermission('nearby');
  if (nativeRes) {
    try {
      localStorage.setItem(STORAGE_NEARBY_GRANTED, nativeRes === 'granted' ? '1' : '0');
    } catch {
      // ignore
    }
    return nativeRes;
  }

  // Request real geolocation permission (required on Android/browsers for Wi-Fi & nearby discovery)
  const geoStatus = await requestGeolocationPermission();

  if (openBluetoothPicker) {
    try {
      const nav = navigator as Navigator & {
        bluetooth?: {
          requestDevice?: (opts: { acceptAllDevices: boolean }) => Promise<unknown>;
        };
      };
      if (nav.bluetooth?.requestDevice) {
        try {
          await nav.bluetooth.requestDevice({ acceptAllDevices: true });
          localStorage.setItem(STORAGE_NEARBY_GRANTED, '1');
          return 'granted';
        } catch (err) {
          const name = err instanceof Error ? err.name : '';
          if (name === 'SecurityError') {
            return 'denied';
          }
        }
      }
    } catch {
      // ignore
    }
  }

  return geoStatus;
}

export interface BackgroundNotificationOptions {
  title: string;
  body: string;
  tag?: string;
  room?: string;
  icon?: string;
  force?: boolean;
}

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
