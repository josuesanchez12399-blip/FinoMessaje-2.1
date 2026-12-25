import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, onAuthStateChanged, signInAnonymously, type Auth, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  increment,
  initializeFirestore,
  limit,
  onSnapshot,
  orderBy,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  FramePreset,
  ProfileData,
  SocialPost,
  SocialPostComment,
  SocialPostKind,
  SocialReportReason,
  WorkshopItem,
} from '../types';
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

// ---------------------------------------------------------
// GLOBAL WORKSHOP SYNC (Themes, Fonts, Icons, Games, 30-Sticker Packs)
// ---------------------------------------------------------
const WS_CHUNK_LEN = 60000;
const WS_MAX_CHUNKS = 55;

export async function publishWorkshopItemToFirestore(
  item: WorkshopItem
): Promise<boolean> {
  const user = await ensureAnonymousAuth();
  if (!user) return false;
  const safeId = sanitizeId(item.id, `ws_${Date.now()}`);
  const headerPath = `workshop/${safeId}`;
  try {
    const payload = JSON.stringify(item);
    const totalChunks = Math.max(1, Math.ceil(payload.length / WS_CHUNK_LEN));
    if (totalChunks > WS_MAX_CHUNKS) {
      console.warn('[FinoMessage] Workshop item too large for Firestore chunks:', totalChunks);
      return false;
    }

    const headerRef = doc(firebaseDb, 'workshop', safeId);
    const existingSnap = await getDoc(headerRef).catch(() => null);
    const batch0 = writeBatch(firebaseDb);

    if (!existingSnap || !existingSnap.exists()) {
      batch0.set(headerRef, {
        id: safeId,
        kind: item.kind,
        title: String(item.title || 'Mod').slice(0, 64),
        description: String(item.description || '').slice(0, 160),
        authorUid: user.uid,
        authorId: sanitizeId(item.authorId || user.uid),
        authorName: String(item.authorName || 'Creador').slice(0, 64),
        chunkCount: totalChunks,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch0.update(headerRef, {
        title: String(item.title || 'Mod').slice(0, 64),
        description: String(item.description || '').slice(0, 160),
        authorName: String(item.authorName || 'Creador').slice(0, 64),
        chunkCount: totalChunks,
        updatedAt: serverTimestamp(),
      });
    }

    const firstBatchCount = Math.min(totalChunks, 8);
    for (let i = 0; i < firstBatchCount; i++) {
      const chunkRef = doc(firebaseDb, 'workshop', safeId, 'chunks', `c_${i}`);
      batch0.set(chunkRef, {
        itemId: safeId,
        idx: i,
        authorUid: user.uid,
        data: payload.slice(i * WS_CHUNK_LEN, (i + 1) * WS_CHUNK_LEN),
      });
    }
    await batch0.commit();

    // Commit any remaining chunks in groups of 8 (keeps batches compact)
    for (let start = firstBatchCount; start < totalChunks; start += 8) {
      const batchN = writeBatch(firebaseDb);
      const end = Math.min(totalChunks, start + 8);
      for (let i = start; i < end; i++) {
        const chunkRef = doc(firebaseDb, 'workshop', safeId, 'chunks', `c_${i}`);
        batchN.set(chunkRef, {
          itemId: safeId,
          idx: i,
          authorUid: user.uid,
          data: payload.slice(i * WS_CHUNK_LEN, (i + 1) * WS_CHUNK_LEN),
        });
      }
      await batchN.commit();
    }

    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, headerPath);
    return false;
  }
}

export async function deleteWorkshopItemFromFirestore(itemId: string): Promise<boolean> {
  const user = await ensureAnonymousAuth();
  if (!user) return false;
  const safeId = sanitizeId(itemId);
  const path = `workshop/${safeId}`;
  try {
    const chunksSnap = await getDocs(
      query(collection(firebaseDb, 'workshop', safeId, 'chunks'), where('itemId', '==', safeId), limit(60))
    ).catch(() => null);
    if (chunksSnap && !chunksSnap.empty) {
      const batch = writeBatch(firebaseDb);
      chunksSnap.forEach((d) => batch.delete(d.ref));
      batch.delete(doc(firebaseDb, 'workshop', safeId));
      await batch.commit();
    } else {
      await deleteDoc(doc(firebaseDb, 'workshop', safeId));
    }
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
    return false;
  }
}

const fetchedWorkshopVersionCache = new Map<string, number>();

export function subscribeCloudWorkshopItems(
  onItem: (item: WorkshopItem) => void,
  onDelete: (authorId: string, itemId: string) => void
): Unsubscribe {
  const uid = firebaseAuth.currentUser?.uid;
  if (!uid) return () => {};
  const path = 'workshop';
  const q = query(collection(firebaseDb, path), limit(80));
  return onSnapshot(
    q,
    (snap) => {
      const aliveIds = new Set<string>();
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const id = String(d.id || docSnap.id);
        const kind = String(d.kind || '');
        if (!['theme', 'font_pack', 'icon_pack', 'sticker_pack', 'game'].includes(kind)) return;
        aliveIds.add(id);

        const updatedMs =
          d.updatedAt && typeof d.updatedAt.toMillis === 'function'
            ? d.updatedAt.toMillis()
            : Date.now();
        const cachedVer = fetchedWorkshopVersionCache.get(id);
        if (cachedVer && cachedVer >= updatedMs) return;
        fetchedWorkshopVersionCache.set(id, updatedMs);

        // Fetch full chunked payload asynchronously
        void (async () => {
          try {
            const chunksSnap = await getDocs(
              query(
                collection(firebaseDb, 'workshop', id, 'chunks'),
                where('itemId', '==', id),
                limit(60)
              )
            );
            if (chunksSnap.empty) return;
            const ordered: { idx: number; data: string }[] = [];
            chunksSnap.forEach((cSnap) => {
              const cd = cSnap.data();
              if (typeof cd.data === 'string') {
                ordered.push({ idx: Number(cd.idx || 0), data: cd.data });
              }
            });
            ordered.sort((a, b) => a.idx - b.idx);
            const expectedCount = Number(d.chunkCount || ordered.length);
            if (ordered.length < expectedCount) return;
            const parsed = JSON.parse(ordered.map((c) => c.data).join('')) as WorkshopItem;
            if (parsed && parsed.id && parsed.kind && parsed.title) {
              onItem(parsed);
            }
          } catch (err) {
            fetchedWorkshopVersionCache.delete(id);
            handleFirestoreError(err, OperationType.LIST, `workshop/${id}/chunks`);
          }
        })();
      });

      // Notify removals only for items previously seen from Firestore
      fetchedWorkshopVersionCache.forEach((_ts, seenId) => {
        if (!aliveIds.has(seenId)) {
          fetchedWorkshopVersionCache.delete(seenId);
          onDelete('', seenId);
        }
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

// ---------------------------------------------------------
// SOCIAL FEED & REELS (Facebook-style Posts, Likes, Comments, Shares, Reports)
// ---------------------------------------------------------
const POST_CHUNK_LEN = 60000;
const POST_MAX_CHUNKS = 58;
const postMediaCache = new Map<string, string>();
const VALID_POST_KINDS: SocialPostKind[] = ['photo', 'meme', 'video', 'reel'];

export function getCachedPostMedia(postId: string): string {
  return postMediaCache.get(postId) || '';
}

export async function publishSocialPostToFirestore(
  post: SocialPost
): Promise<'synced' | 'too_large' | 'local-only'> {
  const user = await ensureAnonymousAuth();
  if (!user) return 'local-only';
  const safeId = sanitizeId(post.id, `p_${Date.now()}`);
  const headerPath = `posts/${safeId}`;
  try {
    const rawMedia = post.mediaData || '';
    const totalChunks = rawMedia ? Math.ceil(rawMedia.length / POST_CHUNK_LEN) : 0;
    if (totalChunks > POST_MAX_CHUNKS) {
      return 'too_large';
    }

    const safeAvatar =
      post.authorAvatar && post.authorAvatar.length <= 27500 ? post.authorAvatar : '';
    const headerRef = doc(firebaseDb, 'posts', safeId);
    const batch0 = writeBatch(firebaseDb);

    batch0.set(headerRef, {
      id: safeId,
      kind: VALID_POST_KINDS.includes(post.kind) ? post.kind : 'photo',
      caption: String(post.caption || '').trim().slice(0, 600),
      authorUid: user.uid,
      authorId: sanitizeId(post.authorId || user.uid),
      authorName: String(post.authorName || 'Usuario').trim().slice(0, 64) || 'Usuario',
      authorAvatar: safeAvatar,
      authorVerified: Boolean(post.authorVerified),
      authorCreator: Boolean(post.authorCreator),
      mediaMime: String(post.mediaMime || '').slice(0, 64),
      chunkCount: totalChunks,
      likeCount: 0,
      commentCount: 0,
      shareCount: 0,
      reportCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const firstBatchCount = Math.min(totalChunks, 8);
    for (let i = 0; i < firstBatchCount; i++) {
      const chunkRef = doc(firebaseDb, 'posts', safeId, 'chunks', `c_${i}`);
      batch0.set(chunkRef, {
        postId: safeId,
        idx: i,
        authorUid: user.uid,
        data: rawMedia.slice(i * POST_CHUNK_LEN, (i + 1) * POST_CHUNK_LEN),
      });
    }
    await batch0.commit();

    for (let start = firstBatchCount; start < totalChunks; start += 8) {
      const batchN = writeBatch(firebaseDb);
      const end = Math.min(totalChunks, start + 8);
      for (let i = start; i < end; i++) {
        const chunkRef = doc(firebaseDb, 'posts', safeId, 'chunks', `c_${i}`);
        batchN.set(chunkRef, {
          postId: safeId,
          idx: i,
          authorUid: user.uid,
          data: rawMedia.slice(i * POST_CHUNK_LEN, (i + 1) * POST_CHUNK_LEN),
        });
      }
      await batchN.commit();
    }

    if (rawMedia) postMediaCache.set(safeId, rawMedia);
    return 'synced';
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, headerPath);
    return 'local-only';
  }
}

export async function fetchSocialPostMedia(
  postId: string,
  chunkCount: number
): Promise<string> {
  const safeId = sanitizeId(postId);
  if (!safeId || chunkCount <= 0) return '';
  const cached = postMediaCache.get(safeId);
  if (cached) return cached;
  const user = await ensureAnonymousAuth();
  if (!user) return '';
  const path = `posts/${safeId}/chunks`;
  try {
    const snap = await getDocs(
      query(collection(firebaseDb, 'posts', safeId, 'chunks'), where('postId', '==', safeId), limit(60))
    );
    if (snap.empty) return '';
    const ordered: { idx: number; data: string }[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (typeof d.data === 'string') {
        ordered.push({ idx: Number(d.idx || 0), data: d.data });
      }
    });
    ordered.sort((a, b) => a.idx - b.idx);
    if (ordered.length < chunkCount) return '';
    const joined = ordered.map((c) => c.data).join('');
    postMediaCache.set(safeId, joined);
    return joined;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return '';
  }
}

export function subscribeCloudSocialPosts(
  onPosts: (posts: SocialPost[]) => void
): Unsubscribe {
  const uid = firebaseAuth.currentUser?.uid;
  if (!uid) return () => {};
  const path = 'posts';
  const q = query(collection(firebaseDb, path), orderBy('createdAt', 'desc'), limit(45));
  return onSnapshot(
    q,
    (snap) => {
      const list: SocialPost[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const kind = String(d.kind || '') as SocialPostKind;
        if (!VALID_POST_KINDS.includes(kind)) return;
        const createdMs =
          d.createdAt && typeof d.createdAt.toMillis === 'function'
            ? d.createdAt.toMillis()
            : Date.now();
        const updatedMs =
          d.updatedAt && typeof d.updatedAt.toMillis === 'function'
            ? d.updatedAt.toMillis()
            : createdMs;
        const id = String(d.id || docSnap.id);
        list.push({
          id,
          kind,
          caption: String(d.caption || '').slice(0, 600),
          authorUid: String(d.authorUid || ''),
          authorId: String(d.authorId || ''),
          authorName: String(d.authorName || 'Usuario').slice(0, 64),
          authorAvatar: typeof d.authorAvatar === 'string' ? d.authorAvatar : '',
          authorVerified: Boolean(d.authorVerified),
          authorCreator: Boolean(d.authorCreator),
          mediaMime: typeof d.mediaMime === 'string' ? d.mediaMime : '',
          mediaData: postMediaCache.get(id) || '',
          chunkCount: Number(d.chunkCount || 0),
          likeCount: Math.max(0, Number(d.likeCount || 0)),
          commentCount: Math.max(0, Number(d.commentCount || 0)),
          shareCount: Math.max(0, Number(d.shareCount || 0)),
          reportCount: Math.max(0, Number(d.reportCount || 0)),
          createdAt: createdMs,
          updatedAt: updatedMs,
        });
      });
      onPosts(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function checkMyPostReactions(
  postId: string
): Promise<{ liked: boolean; reported: boolean }> {
  const user = await ensureAnonymousAuth();
  if (!user) return { liked: false, reported: false };
  const safeId = sanitizeId(postId);
  try {
    const [likeSnap, repSnap] = await Promise.all([
      getDoc(doc(firebaseDb, 'posts', safeId, 'likes', user.uid)).catch(() => null),
      getDoc(doc(firebaseDb, 'posts', safeId, 'reports', user.uid)).catch(() => null),
    ]);
    return {
      liked: Boolean(likeSnap && likeSnap.exists()),
      reported: Boolean(repSnap && repSnap.exists()),
    };
  } catch {
    return { liked: false, reported: false };
  }
}

export async function toggleSocialPostLikeInFirestore(
  postId: string,
  userName: string,
  shouldLike: boolean
): Promise<boolean> {
  const user = await ensureAnonymousAuth();
  if (!user) return false;
  const safeId = sanitizeId(postId);
  const path = `posts/${safeId}/likes/${user.uid}`;
  try {
    const batch = writeBatch(firebaseDb);
    const postRef = doc(firebaseDb, 'posts', safeId);
    const likeRef = doc(firebaseDb, 'posts', safeId, 'likes', user.uid);
    if (shouldLike) {
      batch.set(likeRef, {
        postId: safeId,
        uid: user.uid,
        userName: String(userName || 'Usuario').slice(0, 64),
        createdAt: serverTimestamp(),
      });
      batch.update(postRef, {
        likeCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.delete(likeRef);
      batch.update(postRef, {
        likeCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
    return false;
  }
}

export function subscribeSocialPostComments(
  postId: string,
  onComments: (comments: SocialPostComment[]) => void
): Unsubscribe {
  const uid = firebaseAuth.currentUser?.uid;
  if (!uid) return () => {};
  const safeId = sanitizeId(postId);
  const path = `posts/${safeId}/comments`;
  const q = query(
    collection(firebaseDb, 'posts', safeId, 'comments'),
    orderBy('createdAt', 'asc'),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: SocialPostComment[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const createdMs =
          d.createdAt && typeof d.createdAt.toMillis === 'function'
            ? d.createdAt.toMillis()
            : Date.now();
        list.push({
          id: String(d.id || docSnap.id),
          postId: safeId,
          authorUid: String(d.authorUid || ''),
          authorId: String(d.authorId || ''),
          authorName: String(d.authorName || 'Usuario').slice(0, 64),
          authorAvatar: typeof d.authorAvatar === 'string' ? d.authorAvatar : '',
          text: String(d.text || '').slice(0, 500),
          createdAt: createdMs,
        });
      });
      onComments(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function addSocialPostCommentToFirestore(
  postId: string,
  comment: { id: string; authorId: string; authorName: string; authorAvatar?: string; text: string }
): Promise<boolean> {
  const cleanText = String(comment.text || '').trim().slice(0, 500);
  if (!cleanText) return false;
  const user = await ensureAnonymousAuth();
  if (!user) return false;
  const safePost = sanitizeId(postId);
  const safeComment = sanitizeId(comment.id, `cm_${Date.now()}`);
  const path = `posts/${safePost}/comments/${safeComment}`;
  try {
    const safeAvatar =
      comment.authorAvatar && comment.authorAvatar.length <= 27500 ? comment.authorAvatar : '';
    const batch = writeBatch(firebaseDb);
    batch.set(doc(firebaseDb, 'posts', safePost, 'comments', safeComment), {
      id: safeComment,
      postId: safePost,
      authorUid: user.uid,
      authorId: sanitizeId(comment.authorId || user.uid),
      authorName: String(comment.authorName || 'Usuario').trim().slice(0, 64) || 'Usuario',
      authorAvatar: safeAvatar,
      text: cleanText,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(firebaseDb, 'posts', safePost), {
      commentCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
    return false;
  }
}

export async function deleteSocialPostCommentFromFirestore(
  postId: string,
  commentId: string
): Promise<boolean> {
  const user = await ensureAnonymousAuth();
  if (!user) return false;
  const safePost = sanitizeId(postId);
  const safeComment = sanitizeId(commentId);
  const path = `posts/${safePost}/comments/${safeComment}`;
  try {
    const batch = writeBatch(firebaseDb);
    batch.delete(doc(firebaseDb, 'posts', safePost, 'comments', safeComment));
    batch.update(doc(firebaseDb, 'posts', safePost), {
      commentCount: increment(-1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
    return false;
  }
}

export async function incrementSocialPostShareInFirestore(postId: string): Promise<boolean> {
  const user = await ensureAnonymousAuth();
  if (!user) return false;
  const safePost = sanitizeId(postId);
  const path = `posts/${safePost}`;
  try {
    await updateDoc(doc(firebaseDb, 'posts', safePost), {
      shareCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    return false;
  }
}

export async function reportSocialPostInFirestore(
  postId: string,
  reporterName: string,
  reason: SocialReportReason,
  details = ''
): Promise<'ok' | 'already' | 'local-only'> {
  const user = await ensureAnonymousAuth();
  if (!user) return 'local-only';
  const safePost = sanitizeId(postId);
  const path = `posts/${safePost}/reports/${user.uid}`;
  try {
    const repRef = doc(firebaseDb, 'posts', safePost, 'reports', user.uid);
    const existing = await getDoc(repRef).catch(() => null);
    if (existing && existing.exists()) return 'already';
    const batch = writeBatch(firebaseDb);
    batch.set(repRef, {
      postId: safePost,
      uid: user.uid,
      reporterName: String(reporterName || 'Usuario').slice(0, 64),
      reason,
      details: String(details || '').trim().slice(0, 240),
      createdAt: serverTimestamp(),
    });
    batch.update(doc(firebaseDb, 'posts', safePost), {
      reportCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return 'ok';
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
    return 'local-only';
  }
}

export async function deleteSocialPostFromFirestore(postId: string): Promise<boolean> {
  const user = await ensureAnonymousAuth();
  if (!user) return false;
  const safePost = sanitizeId(postId);
  const path = `posts/${safePost}`;
  try {
    const chunksSnap = await getDocs(
      query(collection(firebaseDb, 'posts', safePost, 'chunks'), where('postId', '==', safePost), limit(60))
    ).catch(() => null);
    const batch = writeBatch(firebaseDb);
    if (chunksSnap && !chunksSnap.empty) {
      chunksSnap.forEach((d) => batch.delete(d.ref));
    }
    batch.delete(doc(firebaseDb, 'posts', safePost));
    await batch.commit();
    postMediaCache.delete(safePost);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
    return false;
  }
}

