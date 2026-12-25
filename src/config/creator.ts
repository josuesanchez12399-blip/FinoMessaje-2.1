/**
 * Clave Maestra de Creador de FinoMessage.
 * Edita esta constante si deseas cambiar la clave secreta para el gesto de 5 toques.
 * Recuerda actualizar también el hash SHA-256 en firestore.rules.
 */
export const CREATOR_MASTER_KEY = 'CLAVE-MAESTRA-FINO-2026';

export const CREATOR_KEY_SHA256 =
  '82017ad2c5aa33238703e40e71fa7d7370ace3b072fc1aba45cdcf12f7c1e98c';

export const SECRET_TAP_COUNT = 5;
export const SECRET_TAP_WINDOW_MS = 2600;

export async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const bytes = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return input === CREATOR_MASTER_KEY ? CREATOR_KEY_SHA256 : '';
}

export async function verifyCreatorMasterKey(candidate: string): Promise<boolean> {
  const trimmed = candidate.trim();
  if (!trimmed) return false;
  if (trimmed === CREATOR_MASTER_KEY) return true;
  const hash = await sha256Hex(trimmed);
  return hash === CREATOR_KEY_SHA256;
}
