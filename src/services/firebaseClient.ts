import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, signInAnonymously, type Auth, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  limit,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { FramePreset, ProfileData } from '../types';
import { sha256Hex, verifyCreatorMasterKey } from '../config/creator';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export interface CloudUserRecord {
  uid: string;
  clientId: string;
  name: string;
  nameLower: string;
  bio: string;
  avatarUrl: string;
  framePreset: FramePreset;
  isVerified: boolean;
  isCreator: boolean;
  isBanned?: boolean;
  banReason?: string;
  online: boolean;
}

const VALID_FRAMES: FramePreset[] = [
  'none',
  'silver',
  'crystal',
  'gold',
  'crown',
  'neon',
  'custom',
];

export const STORAGE_CLOUD_USERS_CACHE = 'finomessage_cloud_users_v1';

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let anonAuthWarned = false;

function initFirebase() {
  if (appInstance && authInstance && dbInstance) {
    return { app: appInstance, auth: authInstance, db: dbInstance };
  }
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  let db: Firestore;
  try {
    db = initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
  appInstance = app;
  authInstance = auth;
  dbInstance = db;
  return { app, auth, db };
}

export const { app: firebaseApp, auth: firebaseAuth, db: firebaseDb } = initFirebase();

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  rethrow = false
): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: firebaseAuth.currentUser?.uid,
      email: firebaseAuth.currentUser?.email,
      emailVerified: firebaseAuth.currentUser?.emailVerified,
      isAnonymous: firebaseAuth.currentUser?.isAnonymous,
      tenantId: firebaseAuth.currentUser?.tenantId,
      providerInfo:
        firebaseAuth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  if (rethrow) {
    throw new Error(JSON.stringify(errInfo));
  }
  return errInfo;
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(firebaseDb, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('[FinoMessage] Firebase trabajando en modo offline con caché local.');
    }
    return false;
  }
}

export function sanitizeId(raw: string, fallback = 'user'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  return cleaned || fallback;
}

function normalizeFrame(frame: unknown): FramePreset {
  return VALID_FRAMES.includes(frame as FramePreset) ? (frame as FramePreset) : 'none';
}

export function readCachedCloudUsers(): CloudUserRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_CLOUD_USERS_CACHE);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CloudUserRecord =>
        Boolean(item && typeof item.uid === 'string' && typeof item.name === 'string')
    );
  } catch {
    return [];
  }
}

export function writeCachedCloudUsers(users: CloudUserRecord[]): void {
  try {
    const compact = users.slice(0, 150).map((u) => ({
      uid: u.uid,
      clientId: u.clientId,
      name: u.name,
      nameLower: u.nameLower,
      bio: u.bio,
      avatarUrl: u.avatarUrl && u.avatarUrl.length <= 28000 ? u.avatarUrl : '',
      framePreset: u.framePreset,
      isVerified: Boolean(u.isVerified),
      isCreator: Boolean(u.isCreator),
      isBanned: Boolean(u.isBanned),
      banReason: u.banReason ? String(u.banReason).slice(0, 160) : '',
      online: Boolean(u.online),
    }));
    localStorage.setItem(STORAGE_CLOUD_USERS_CACHE, JSON.stringify(compact));
  } catch {
    // ignore storage quota errors
  }
}

let anonSignInPromise: Promise<User | null> | null = null;

export async function ensureAnonymousAuth(): Promise<User | null> {
  if (firebaseAuth.currentUser) return firebaseAuth.currentUser;
  if (anonSignInPromise) return anonSignInPromise;

  anonSignInPromise = (async () => {
    try {
      const cred = await signInAnonymously(firebaseAuth);
      return cred.user;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        !anonAuthWarned &&
        (msg.includes('operation-not-allowed') || msg.includes('admin-restricted-operation'))
      ) {
        anonAuthWarned = true;
        console.warn(
          '[FinoMessage] Anonymous Auth no está habilitado aún en Firebase Console. Actívalo en Authentication → Sign-in method → Anonymous. Mientras tanto la app funciona con caché local offline.'
        );
      }
      return null;
    } finally {
      anonSignInPromise = null;
    }
  })();

  return anonSignInPromise;
}

export function subscribeAuthReady(cb: (user: User | null, ready: boolean) => void): Unsubscribe {
  return onAuthStateChanged(firebaseAuth, (user) => {
    cb(user, true);
  });
}

export function buildUserPayload(profile: ProfileData, uid: string, clientId: string) {
  const safeName = (profile.name || '').trim().slice(0, 28);
  const name = safeName.length >= 2 ? safeName : 'Usuario';
  const bio = (profile.bio || 'Disponible en FinoMessage').trim().slice(0, 120);
  const avatarUrl =
    profile.avatarData && profile.avatarData.length <= 58000 ? profile.avatarData : '';
  return {
    uid: sanitizeId(uid),
    clientId: sanitizeId(clientId),
    name,
    nameLower: name.toLowerCase(),
    bio,
    avatarUrl,
    framePreset: normalizeFrame(profile.framePreset),
    online: true,
  };
}

export async function syncOwnProfileToFirestore(
  profile: ProfileData,
  clientId: string,
  existsInCloud: boolean
): Promise<boolean> {
  const user = await ensureAnonymousAuth();
  if (!user) return false;
  const path = `users/${user.uid}`;
  const base = buildUserPayload(profile, user.uid, clientId);
  try {
    if (!existsInCloud) {
      await setDoc(doc(firebaseDb, 'users', user.uid), {
        ...base,
        isVerified: false,
        isCreator: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(firebaseDb, 'users', user.uid), {
        name: base.name,
        nameLower: base.nameLower,
        bio: base.bio,
        avatarUrl: base.avatarUrl,
        framePreset: base.framePreset,
        online: true,
        updatedAt: serverTimestamp(),
      });
    }
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (existsInCloud && (msg.includes('No document to update') || msg.includes('not-found'))) {
      try {
        await setDoc(doc(firebaseDb, 'users', user.uid), {
          ...base,
          isVerified: false,
          isCreator: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch (createErr) {
        handleFirestoreError(createErr, OperationType.CREATE, path);
        return false;
      }
    }
    handleFirestoreError(err, existsInCloud ? OperationType.UPDATE : OperationType.CREATE, path);
    return false;
  }
}

export function subscribeCloudUsers(
  onUsers: (users: CloudUserRecord[]) => void,
  onError?: (err: FirestoreErrorInfo) => void
): Unsubscribe {
  const uid = firebaseAuth.currentUser?.uid;
  if (!uid) return () => {};
  const path = 'users';
  const usersQuery = query(collection(firebaseDb, path), limit(100));
  return onSnapshot(
    usersQuery,
    (snap) => {
      const list: CloudUserRecord[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (typeof d.name !== 'string') return;
        list.push({
          uid: String(d.uid || docSnap.id),
          clientId: String(d.clientId || docSnap.id),
          name: String(d.name).slice(0, 28),
          nameLower: String(d.nameLower || d.name).toLowerCase().slice(0, 28),
          bio: String(d.bio || 'Disponible en FinoMessage').slice(0, 120),
          avatarUrl: typeof d.avatarUrl === 'string' ? d.avatarUrl : '',
          framePreset: normalizeFrame(d.framePreset),
          isVerified: Boolean(d.isVerified),
          isCreator: Boolean(d.isCreator),
          isBanned: Boolean(d.isBanned),
          banReason: typeof d.banReason === 'string' ? d.banReason.slice(0, 160) : '',
          online: Boolean(d.online),
        });
      });
      writeCachedCloudUsers(list);
      onUsers(list);
    },
    (error) => {
      const info = handleFirestoreError(error, OperationType.LIST, path);
      onError?.(info);
    }
  );
}

/**
 * Promotes the authenticated user to isCreator: true and isVerified: true
 * using an atomic Firestore batch that first proves knowledge of the master key
 * via its SHA-256 hash stored in /creators/{uid}.
 */
export async function unlockCreatorInFirestore(
  masterKey: string,
  profile: ProfileData,
  clientId: string,
  profileExistsInCloud: boolean
): Promise<'synced' | 'local-only' | 'invalid'> {
  const valid = await verifyCreatorMasterKey(masterKey);
  if (!valid) return 'invalid';

  const user = await ensureAnonymousAuth();
  if (!user) return 'local-only';

  const keyHash = await sha256Hex(masterKey.trim());
  if (!keyHash) return 'local-only';

  const batchPath = `creators/${user.uid}`;
  try {
    const batch = writeBatch(firebaseDb);
    const creatorRef = doc(firebaseDb, 'creators', user.uid);
    const userRef = doc(firebaseDb, 'users', user.uid);

    batch.set(creatorRef, {
      uid: user.uid,
      keyHash,
      createdAt: serverTimestamp(),
    });

    if (profileExistsInCloud) {
      batch.update(userRef, {
        isCreator: true,
        isVerified: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      const base = buildUserPayload(profile, user.uid, clientId);
      batch.set(userRef, {
        ...base,
        isCreator: true,
        isVerified: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return 'synced';
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, batchPath);
    return 'local-only';
  }
}

export async function toggleUserVerifiedInFirestore(
  targetUid: string,
  nextVerified: boolean
): Promise<boolean> {
  const user = await ensureAnonymousAuth();
  if (!user) return false;
  const safeTarget = sanitizeId(targetUid);
  const path = `users/${safeTarget}`;
  try {
    await updateDoc(doc(firebaseDb, 'users', safeTarget), {
      isVerified: Boolean(nextVerified),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    return false;
  }
}

export async function setUserBannedInFirestore(
  targetUid: string,
  nextBanned: boolean,
  reason = 'Suspendido por el Creador'
): Promise<boolean> {
  const user = await ensureAnonymousAuth();
  if (!user) return false;
  const safeTarget = sanitizeId(targetUid);
  const path = `users/${safeTarget}`;
  try {
    await updateDoc(doc(firebaseDb, 'users', safeTarget), {
      isBanned: Boolean(nextBanned),
      banReason: nextBanned ? String(reason || 'Suspendido por el Creador').slice(0, 160) : '',
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    return false;
  }
}

export async function deleteUserAccountInFirestore(targetUid: string): Promise<boolean> {
  const user = await ensureAnonymousAuth();
  if (!user) return false;
  const safeTarget = sanitizeId(targetUid);
  const path = `users/${safeTarget}`;
  try {
    await deleteDoc(doc(firebaseDb, 'users', safeTarget));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
    return false;
  }
}

export async function deleteChatRoomInFirestore(roomCode: string): Promise<boolean> {
  const user = await ensureAnonymousAuth();
  if (!user) return false;
  const safeRoom = sanitizeId(roomCode, 'general');
  const path = `rooms/${safeRoom}`;
  try {
    await deleteDoc(doc(firebaseDb, 'rooms', safeRoom));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
    return false;
  }
}

export async function syncMessageToFirestore(
  roomCode: string,
  msgId: string,
  senderClientId: string,
  senderName: string,
  text: string
): Promise<boolean> {
  const cleanText = String(text || '').trim().slice(0, 2000);
  if (!cleanText) return false;
  const user = await ensureAnonymousAuth();
  if (!user) return false;

  const safeRoom = sanitizeId(roomCode, 'general');
  const safeMsg = sanitizeId(msgId, `m_${Date.now()}`);
  const msgPath = `rooms/${safeRoom}/messages/${safeMsg}`;

  try {
    const batch = writeBatch(firebaseDb);
    const roomRef = doc(firebaseDb, 'rooms', safeRoom);
    const msgRef = doc(firebaseDb, 'rooms', safeRoom, 'messages', safeMsg);
    const roomSnap = await getDoc(roomRef).catch(() => null);

    if (!roomSnap || !roomSnap.exists()) {
      batch.set(roomRef, {
        roomId: safeRoom,
        title: safeRoom.slice(0, 80),
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(roomRef, {
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(msgRef, {
      id: safeMsg,
      roomId: safeRoom,
      senderUid: user.uid,
      senderClientId: sanitizeId(senderClientId),
      senderName: String(senderName || 'Usuario').slice(0, 64),
      text: cleanText,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, msgPath);
    return false;
  }
}
