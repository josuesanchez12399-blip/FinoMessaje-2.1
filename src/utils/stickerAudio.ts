import { dataUrlToBlobUrl } from './media';

let activeStickerAudio: HTMLAudioElement | null = null;
let sharedAudioCtx: AudioContext | null = null;
let activeBufferSource: AudioBufferSourceNode | null = null;

function getAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function isVideoStickerSrc(src?: string): boolean {
  if (!src) return false;
  if (src.startsWith('data:video/')) return true;
  if (/\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i.test(src)) return true;
  return false;
}

export function stopStickerSound(): void {
  try {
    if (activeStickerAudio) {
      activeStickerAudio.pause();
      activeStickerAudio.currentTime = 0;
      activeStickerAudio = null;
    }
  } catch {
    // ignore
  }
  try {
    if (activeBufferSource) {
      activeBufferSource.stop();
      activeBufferSource = null;
    }
  } catch {
    // ignore
  }
}

async function tryDecodeAndPlay(src: string): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    const res = await fetch(src);
    const buf = await res.arrayBuffer();
    const audioBuf = await ctx.decodeAudioData(buf.slice(0));
    stopStickerSound();
    const node = ctx.createBufferSource();
    node.buffer = audioBuf;
    node.connect(ctx.destination);
    node.onended = () => {
      if (activeBufferSource === node) activeBufferSource = null;
    };
    activeBufferSource = node;
    node.start(0);
    return true;
  } catch {
    return false;
  }
}

/**
 * Reliable cross-platform sticker sound player for mobile WebViews, iOS Safari, and desktop.
 * Uses blob URL -> direct data URL -> Web Audio decodeAudioData fallbacks.
 */
export async function playStickerSound(audioSrc?: string): Promise<boolean> {
  if (!audioSrc) return false;
  stopStickerSound();
  getAudioContext();

  const tryHtmlAudio = (url: string): Promise<boolean> =>
    new Promise((resolve) => {
      try {
        const el = new Audio();
        el.preload = 'auto';
        el.volume = 1;
        el.setAttribute('playsinline', 'true');
        el.src = url;
        activeStickerAudio = el;
        el.onended = () => {
          if (activeStickerAudio === el) activeStickerAudio = null;
        };
        const p = el.play();
        if (p && typeof p.then === 'function') {
          p.then(() => resolve(true)).catch(() => resolve(false));
        } else {
          resolve(true);
        }
      } catch {
        resolve(false);
      }
    });

  const blobUrl = audioSrc.startsWith('data:') ? dataUrlToBlobUrl(audioSrc) : audioSrc;
  if (await tryHtmlAudio(blobUrl)) return true;

  if (blobUrl !== audioSrc && (await tryHtmlAudio(audioSrc))) return true;

  return tryDecodeAndPlay(audioSrc);
}
