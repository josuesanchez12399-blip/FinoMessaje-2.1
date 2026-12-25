import {
  APP_BUILD,
  APP_VERSION,
  GITHUB_COMMITS_URL,
  GITHUB_LATEST_RELEASE_URL,
  GITHUB_VERSION_RAW_URL,
} from '../config/version';

export interface AvailableAppUpdate {
  version: string;
  build: number;
  notes: string;
  source: 'local_sw' | 'version_json' | 'github_release' | 'github_commit';
  assetUrl?: string;
  assetName?: string;
  assetSize?: number;
  commitSha?: string;
  publishedAt?: string;
}

const STORAGE_LAST_COMMIT_KEY = 'finomessage_last_seen_commit_v1';
const SESSION_DISMISSED_VER_KEY = 'finomessage_dismissed_update_session_v1';
const AUTO_CHECK_COOLDOWN_MS = 10 * 60 * 1000;

let inFlightCheck: Promise<AvailableAppUpdate | null> | null = null;
let lastAutoCheckAt = 0;
let lastCheckWasOffline = false;

export function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

export function isUpdateDismissed(version: string): boolean {
  try {
    return sessionStorage.getItem(SESSION_DISMISSED_VER_KEY) === version;
  } catch {
    return false;
  }
}

export function dismissUpdateVersion(version: string) {
  try {
    sessionStorage.setItem(SESSION_DISMISSED_VER_KEY, version);
  } catch {
    // ignore
  }
}

export function shouldRunAutoUpdateCheck(force = false): boolean {
  if (force) return true;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    lastCheckWasOffline = true;
    return false;
  }
  if (lastCheckWasOffline) return true;
  if (lastAutoCheckAt === 0) return true;
  return Date.now() - lastAutoCheckAt >= AUTO_CHECK_COOLDOWN_MS;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500): Promise<{ ok: boolean; data: T | null; networkError: boolean }> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
    if (!res.ok) return { ok: false, data: null, networkError: false };
    const data = (await res.json()) as T;
    return { ok: true, data, networkError: false };
  } catch {
    return { ok: false, data: null, networkError: true };
  } finally {
    window.clearTimeout(timer);
  }
}

async function runUpdateCheck(manual: boolean): Promise<AvailableAppUpdate | null> {
  // 1. Check Service Worker waiting worker first (instant PWA update)
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.update().catch(() => {});
        if (reg.waiting && navigator.serviceWorker.controller) {
          const swVer = `${APP_VERSION}+sw`;
          if (manual || !isUpdateDismissed(swVer)) {
            return {
              version: swVer,
              build: APP_BUILD + 1,
              notes: 'Hay una nueva versión lista para instalar en la app sin salir de FinoMessage.',
              source: 'local_sw',
            };
          }
        }
      }
    } catch {
      // ignore silently
    }
  }

  // Skip remote network calls immediately when offline
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    lastCheckWasOffline = true;
    return null;
  }

  // 2–5. Query all remote sources in parallel so startup check is fast & silent
  const ts = Date.now();
  const [hostedRes, ghVerRes, relRes, commitRes] = await Promise.all([
    fetchJsonWithTimeout<{
      version?: string;
      build?: number;
      notes?: string;
      releasedAt?: string;
    }>(`/version.json?t=${ts}`),
    fetchJsonWithTimeout<{
      version?: string;
      build?: number;
      notes?: string;
      releasedAt?: string;
    }>(`${GITHUB_VERSION_RAW_URL}?t=${ts}`),
    fetchJsonWithTimeout<{
      tag_name?: string;
      name?: string;
      body?: string;
      published_at?: string;
      assets?: { name: string; size: number; browser_download_url: string }[];
    }>(GITHUB_LATEST_RELEASE_URL),
    fetchJsonWithTimeout<{
      sha?: string;
      commit?: { message?: string; committer?: { date?: string } };
    }>(GITHUB_COMMITS_URL),
  ]);

  const anyNetworkSuccess =
    hostedRes.ok || ghVerRes.ok || relRes.ok || commitRes.ok;
  lastCheckWasOffline =
    !anyNetworkSuccess &&
    (hostedRes.networkError ||
      ghVerRes.networkError ||
      relRes.networkError ||
      commitRes.networkError);
  if (!manual) {
    lastAutoCheckAt = Date.now();
  }

  let versionJsonCandidate: AvailableAppUpdate | null = null;
  const checkVersionJson = (
    payload: {
      version?: string;
      build?: number;
      notes?: string;
      releasedAt?: string;
    } | null,
    defaultNote: string
  ): AvailableAppUpdate | null => {
    if (!payload?.version) return null;
    const isNewer =
      compareSemver(payload.version, APP_VERSION) > 0 ||
      (typeof payload.build === 'number' && payload.build > APP_BUILD);
    if (!isNewer) return null;
    return {
      version: payload.version.replace(/^v/i, ''),
      build: payload.build || APP_BUILD + 1,
      notes: payload.notes || defaultNote,
      source: 'version_json',
      publishedAt: payload.releasedAt,
    };
  };

  const hostedCandidate = checkVersionJson(
    hostedRes.data,
    'Mejoras de rendimiento, funciones nuevas y correcciones.'
  );
  const ghCandidate = checkVersionJson(
    ghVerRes.data,
    'Nueva actualización publicada en GitHub.'
  );

  if (hostedCandidate && ghCandidate) {
    const cmp = compareSemver(ghCandidate.version, hostedCandidate.version);
    versionJsonCandidate =
      cmp > 0 || (cmp === 0 && ghCandidate.build >= hostedCandidate.build)
        ? ghCandidate
        : hostedCandidate;
  } else {
    versionJsonCandidate = ghCandidate || hostedCandidate;
  }

  let releaseCandidate: AvailableAppUpdate | null = null;
  const rel = relRes.data;
  if (rel?.tag_name && compareSemver(rel.tag_name, APP_VERSION) > 0) {
    const ver = rel.tag_name.replace(/^v/i, '');
    const apkAsset = rel.assets?.find((a) => /\.apk$/i.test(a.name)) || rel.assets?.[0];
    releaseCandidate = {
      version: ver,
      build: APP_BUILD + 1,
      notes: rel.body?.trim().slice(0, 420) || rel.name || 'Nueva release disponible en GitHub.',
      source: 'github_release',
      assetUrl: apkAsset?.browser_download_url,
      assetName: apkAsset?.name,
      assetSize: apkAsset?.size,
      publishedAt: rel.published_at,
    };
  }

  // Prefer releaseCandidate if it is newer, or equal version with a downloadable asset
  let bestSemverCandidate: AvailableAppUpdate | null = null;
  if (releaseCandidate && versionJsonCandidate) {
    const cmp = compareSemver(releaseCandidate.version, versionJsonCandidate.version);
    if (cmp > 0 || (cmp === 0 && releaseCandidate.assetUrl)) {
      bestSemverCandidate = {
        ...releaseCandidate,
        notes: releaseCandidate.notes || versionJsonCandidate.notes,
      };
    } else {
      bestSemverCandidate = versionJsonCandidate;
    }
  } else {
    bestSemverCandidate = releaseCandidate || versionJsonCandidate;
  }

  if (bestSemverCandidate) {
    if (manual || !isUpdateDismissed(bestSemverCandidate.version)) {
      return bestSemverCandidate;
    }
    return null;
  }

  // Fallback: detect new commit SHA on GitHub main branch
  const commit = commitRes.data;
  if (commit?.sha) {
    const shortSha = commit.sha.slice(0, 7);
    let lastSeen = '';
    try {
      lastSeen = localStorage.getItem(STORAGE_LAST_COMMIT_KEY) || '';
    } catch {
      lastSeen = '';
    }
    if (!lastSeen) {
      // First run: baseline current commit silently so we don't show a false update
      try {
        localStorage.setItem(STORAGE_LAST_COMMIT_KEY, shortSha);
      } catch {
        // ignore
      }
    } else if (lastSeen !== shortSha) {
      const ver = `${APP_VERSION}-${shortSha}`;
      if (manual || !isUpdateDismissed(ver)) {
        return {
          version: ver,
          build: APP_BUILD + 1,
          notes:
            commit.commit?.message?.split('\n')[0]?.slice(0, 220) ||
            'Se detectaron nuevos cambios publicados en GitHub.',
          source: 'github_commit',
          commitSha: shortSha,
          publishedAt: commit.commit?.committer?.date,
        };
      }
    }
  }

  return null;
}

export function checkForAppUpdates(manual = false): Promise<AvailableAppUpdate | null> {
  if (inFlightCheck) return inFlightCheck;
  inFlightCheck = runUpdateCheck(manual).finally(() => {
    inFlightCheck = null;
  });
  return inFlightCheck;
}

export function subscribeToServiceWorkerUpdates(
  onUpdate: (update: AvailableAppUpdate) => void
): () => void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return () => {};
  }

  let cancelled = false;
  let boundReg: ServiceWorkerRegistration | null = null;

  const notifyIfWaiting = (reg: ServiceWorkerRegistration | null) => {
    if (cancelled || !reg?.waiting || !navigator.serviceWorker.controller) return;
    const swVer = `${APP_VERSION}+sw`;
    if (isUpdateDismissed(swVer)) return;
    onUpdate({
      version: swVer,
      build: APP_BUILD + 1,
      notes: 'Hay una nueva versión lista para instalar en la app sin salir de FinoMessage.',
      source: 'local_sw',
    });
  };

  const handleUpdateFound = () => {
    if (!boundReg) return;
    const worker = boundReg.installing;
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed') {
        notifyIfWaiting(boundReg);
      }
    });
  };

  navigator.serviceWorker
    .getRegistration()
    .then((reg) => {
      if (cancelled || !reg) return;
      boundReg = reg;
      notifyIfWaiting(reg);
      reg.addEventListener('updatefound', handleUpdateFound);
    })
    .catch(() => {});

  return () => {
    cancelled = true;
    if (boundReg) {
      boundReg.removeEventListener('updatefound', handleUpdateFound);
    }
  };
}

export async function downloadAndInstallUpdateInApp(
  update: AvailableAppUpdate,
  onProgress: (pct: number, statusText: string) => void
): Promise<{ ok: boolean; message: string; reloaded?: boolean }> {
  try {
    onProgress(10, 'Conectando con la actualización…');

    // If the release has a downloadable binary asset (e.g. APK), download it inside the app via stream
    if (update.assetUrl && update.assetName) {
      try {
        const res = await fetch(update.assetUrl, { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const total = Number(res.headers.get('content-length')) || update.assetSize || 0;
        const reader = res.body?.getReader();
        if (reader) {
          const chunks: Uint8Array[] = [];
          let received = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              chunks.push(value);
              received += value.byteLength;
              const pct = total > 0 ? Math.min(96, Math.round((received / total) * 86) + 10) : 55;
              const mb = (received / (1024 * 1024)).toFixed(1);
              onProgress(pct, `Descargando ${update.assetName} (${mb} MB)…`);
            }
          }
          const blob = new Blob(chunks as BlobPart[], { type: 'application/octet-stream' });
          const blobUrl = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = blobUrl;
          a.download = update.assetName;
          a.style.display = 'none';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          window.setTimeout(() => URL.revokeObjectURL(blobUrl), 8000);
          if (update.commitSha) {
            try {
              localStorage.setItem(STORAGE_LAST_COMMIT_KEY, update.commitSha);
            } catch {
              // ignore
            }
          }
          onProgress(100, '¡Actualización descargada dentro de la app!');
          return {
            ok: true,
            message: `${update.assetName} se descargó correctamente desde la app.`,
          };
        }
      } catch {
        // Fallback to in-app PWA/cache refresh below if GitHub binary blocks CORS
        onProgress(35, 'Actualizando caché interno de la app…');
      }
    }

    // In-app web/PWA bundle refresh + cache purge + Service Worker activation
    if (update.commitSha) {
      try {
        localStorage.setItem(STORAGE_LAST_COMMIT_KEY, update.commitSha);
      } catch {
        // ignore
      }
    }

    onProgress(40, 'Descargando recursos nuevos en segundo plano…');
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    onProgress(70, 'Verificando archivos principales…');
    await Promise.allSettled([
      fetch(`/index.html?upd=${Date.now()}`, { cache: 'reload' }),
      fetch(`/version.json?upd=${Date.now()}`, { cache: 'reload' }),
    ]);

    let reloaded = false;
    const triggerReload = () => {
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    };

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        onProgress(86, 'Instalando nueva versión en la app…');
        await reg.update().catch(() => {});
        if (reg.waiting) {
          navigator.serviceWorker.addEventListener('controllerchange', triggerReload, {
            once: true,
          });
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
      }
    }

    onProgress(100, '¡Listo! Reiniciando FinoMessage…');
    window.setTimeout(triggerReload, 650);
    return {
      ok: true,
      reloaded: true,
      message: 'Actualización instalada. Reiniciando…',
    };
  } catch {
    return {
      ok: false,
      message: 'No se pudo descargar la actualización en este momento. Intenta de nuevo.',
    };
  }
}
