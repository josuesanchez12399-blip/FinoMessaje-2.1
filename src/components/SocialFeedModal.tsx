import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ProfileData,
  SocialPost,
  SocialPostComment,
  SocialPostKind,
  SocialReportReason,
} from '../types';
import { CLIENT_ID, formatChatTimeShort } from '../utils/media';
import { MiniAvatar } from './Avatar';
import { VerifiedBadge } from './VerifiedBadge';
import {
  addSocialPostCommentToFirestore,
  checkMyPostReactions,
  deleteSocialPostCommentFromFirestore,
  deleteSocialPostFromFirestore,
  fetchSocialPostMedia,
  getCachedPostMedia,
  incrementSocialPostShareInFirestore,
  publishSocialPostToFirestore,
  reportSocialPostInFirestore,
  subscribeCloudSocialPosts,
  subscribeSocialPostComments,
  toggleSocialPostLikeInFirestore,
} from '../services/firebaseClient';
import { FinoDB } from '../services/finoDb';

interface SocialFeedModalProps {
  open: boolean;
  myProfile: ProfileData;
  myName: string;
  onClose: () => void;
  onShareToChat?: (post: SocialPost) => void;
  onToast: (msg: string) => void;
}

const FEED_CACHE_KEY = 'social_feed_v1';
const FEED_LOCAL_REACTIONS_KEY = 'social_feed_reactions_v1';
const MAX_VIDEO_BYTES = 2_450_000; // ~3.26 MB base64 -> fits comfortably inside 58 x 60KB chunks

const KIND_LABELS: Record<SocialPostKind, string> = {
  meme: 'Meme',
  photo: 'Foto',
  video: 'Video',
  reel: 'Reel',
};

const REPORT_REASONS: { id: SocialReportReason; label: string }[] = [
  { id: 'spam', label: 'Spam o publicidad' },
  { id: 'inapropiado', label: 'Contenido inapropiado' },
  { id: 'acoso', label: 'Acoso o discurso de odio' },
  { id: 'violencia', label: 'Violencia o contenido peligroso' },
  { id: 'otro', label: 'Otro motivo' },
];

function formatRelative(ts: number): string {
  const diff = Math.max(0, Date.now() - ts);
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'Ahora';
  if (min < 60) return `Hace ${min} min`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `Hace ${hrs} h`;
  return formatChatTimeShort(ts);
}

async function compressImageWithMemeText(
  file: File,
  topText: string,
  bottomText: string
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('read_failed'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('img_load_failed'));
    el.src = dataUrl;
  });

  const maxSide = 980;
  const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, w, h);

  const drawMemeLine = (text: string, isTop: boolean) => {
    const clean = text.trim().toUpperCase();
    if (!clean) return;
    const fontSize = Math.max(22, Math.round(w * 0.075));
    ctx.font = `900 ${fontSize}px Impact, "Arial Black", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = isTop ? 'top' : 'bottom';
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = Math.max(3, Math.round(fontSize * 0.14));
    ctx.lineJoin = 'round';
    const maxW = w * 0.9;
    const y = isTop ? Math.round(h * 0.04) : Math.round(h * 0.96);
    ctx.strokeText(clean, w / 2, y, maxW);
    ctx.fillText(clean, w / 2, y, maxW);
  };

  drawMemeLine(topText, true);
  drawMemeLine(bottomText, false);

  let out = canvas.toDataURL('image/webp', 0.8);
  if (!out.startsWith('data:image/webp') || out.length > 900000) {
    out = canvas.toDataURL('image/jpeg', 0.78);
  }
  return out;
}

interface PostMediaProps {
  post: SocialPost;
  isReel?: boolean;
  muted?: boolean;
  onLoadedMedia?: (postId: string, url: string) => void;
  onOpenLightbox?: (url: string, caption: string) => void;
}

const PostMedia: React.FC<PostMediaProps> = ({
  post,
  isReel = false,
  muted = true,
  onLoadedMedia,
  onOpenLightbox,
}) => {
  const [src, setSrc] = useState<string>(post.mediaData || getCachedPostMedia(post.id));
  const [loading, setLoading] = useState<boolean>(false);
  const [paused, setPaused] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (post.mediaData) {
      setSrc(post.mediaData);
      return;
    }
    const cached = getCachedPostMedia(post.id);
    if (cached) {
      setSrc(cached);
      return;
    }
    if (!post.chunkCount || post.chunkCount <= 0) return;

    let alive = true;
    setLoading(true);
    fetchSocialPostMedia(post.id, post.chunkCount)
      .then((url) => {
        if (!alive) return;
        if (url) {
          setSrc(url);
          onLoadedMedia?.(post.id, url);
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [post.id, post.mediaData, post.chunkCount, onLoadedMedia]);

  // Auto-play active reel video via IntersectionObserver
  useEffect(() => {
    const isVid = post.kind === 'video' || post.kind === 'reel' || src.startsWith('data:video/');
    if (!isReel || !isVid || !src || !videoRef.current || !wrapRef.current) return;
    const v = videoRef.current;
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio > 0.6) {
            v.play().then(() => setPaused(false)).catch(() => {});
          } else {
            try {
              v.pause();
            } catch {
              // ignore
            }
          }
        });
      },
      { threshold: [0.25, 0.65] }
    );
    obs.observe(wrapRef.current);
    return () => obs.disconnect();
  }, [isReel, post.kind, src]);

  if (loading && !src) {
    return (
      <div className={`fb-media-skeleton${isReel ? ' reel' : ''}`}>
        <span>Cargando…</span>
      </div>
    );
  }
  if (!src) return null;

  const isVideo = post.kind === 'video' || post.kind === 'reel' || src.startsWith('data:video/');

  if (isVideo) {
    return (
      <div
        ref={wrapRef}
        className={`fb-media-wrap${isReel ? ' reel' : ''}`}
        onClick={
          isReel
            ? () => {
                const v = videoRef.current;
                if (!v) return;
                if (v.paused) {
                  v.play().catch(() => {});
                  setPaused(false);
                } else {
                  v.pause();
                  setPaused(true);
                }
              }
            : undefined
        }
      >
        <video
          ref={videoRef}
          src={src}
          className={isReel ? 'fb-reel-video' : 'fb-post-video'}
          controls={!isReel}
          playsInline
          loop
          muted={muted}
          preload="metadata"
        />
        {isReel && paused && <div className="fb-reel-pause-pill">▶ Toca para reproducir</div>}
      </div>
    );
  }

  return (
    <div
      ref={wrapRef}
      className={`fb-media-wrap${isReel ? ' reel' : ''}`}
      onClick={() => onOpenLightbox?.(src, post.caption)}
    >
      <img
        src={src}
        alt={post.caption || KIND_LABELS[post.kind]}
        className={isReel ? 'fb-reel-image' : 'fb-post-image'}
        loading="lazy"
      />
    </div>
  );
};

export const SocialFeedModal: React.FC<SocialFeedModalProps> = ({
  open,
  myProfile,
  myName,
  onClose,
  onShareToChat,
  onToast,
}) => {
  const [viewMode, setViewMode] = useState<'feed' | 'reels'>('feed');
  const [filterKind, setFilterKind] = useState<'all' | SocialPostKind>('all');
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const [reportedMap, setReportedMap] = useState<Record<string, boolean>>({});
  const [reelsMuted, setReelsMuted] = useState(true);
  const [loadedMediaMap, setLoadedMediaMap] = useState<Record<string, string>>({});

  // Composer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [draftKind, setDraftKind] = useState<SocialPostKind>('meme');
  const [draftCaption, setDraftCaption] = useState('');
  const [memeTopText, setMemeTopText] = useState('');
  const [memeBottomText, setMemeBottomText] = useState('');
  const [draftFile, setDraftFile] = useState<File | null>(null);
  const [draftPreview, setDraftPreview] = useState('');
  const [publishing, setPublishing] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Comments drawer
  const [commentPost, setCommentPost] = useState<SocialPost | null>(null);
  const [comments, setComments] = useState<SocialPostComment[]>([]);
  const [commentDraft, setCommentDraft] = useState('');
  const [sendingComment, setSendingComment] = useState(false);

  // Report modal
  const [reportPost, setReportPost] = useState<SocialPost | null>(null);
  const [reportReason, setReportReason] = useState<SocialReportReason>('inapropiado');
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  // Image lightbox
  const [lightbox, setLightbox] = useState<{ url: string; caption: string } | null>(null);

  // Load local cache first (instant offline display)
  useEffect(() => {
    if (!open) return;
    FinoDB.getKV<SocialPost[]>(FEED_CACHE_KEY)
      .then((cached) => {
        if (Array.isArray(cached) && cached.length > 0) {
          setPosts((prev) => (prev.length > 0 ? prev : cached));
        }
      })
      .catch(() => {});
    FinoDB.getKV<{ liked: Record<string, boolean>; reported: Record<string, boolean> }>(
      FEED_LOCAL_REACTIONS_KEY
    )
      .then((r) => {
        if (r?.liked) setLikedMap((prev) => ({ ...r.liked, ...prev }));
        if (r?.reported) setReportedMap((prev) => ({ ...r.reported, ...prev }));
      })
      .catch(() => {});
  }, [open]);

  // Persist local cache
  const saveLocalReactions = useCallback(
    (nextLiked: Record<string, boolean>, nextReported: Record<string, boolean>) => {
      FinoDB.setKV(FEED_LOCAL_REACTIONS_KEY, { liked: nextLiked, reported: nextReported }).catch(
        () => {}
      );
    },
    []
  );

  // Subscribe to cloud Firestore posts when modal is open
  useEffect(() => {
    if (!open) return;
    const unsub = subscribeCloudSocialPosts((cloudPosts) => {
      setPosts((prev) => {
        const localOnly = prev.filter((p) => p.localOnly);
        const mergedMap = new Map<string, SocialPost>();
        cloudPosts.forEach((cp) => {
          mergedMap.set(cp.id, cp);
        });
        localOnly.forEach((lp) => {
          if (!mergedMap.has(lp.id)) mergedMap.set(lp.id, lp);
        });
        const merged = Array.from(mergedMap.values()).sort((a, b) => b.createdAt - a.createdAt);
        FinoDB.setKV(FEED_CACHE_KEY, merged.slice(0, 35)).catch(() => {});
        return merged;
      });
      // Check my like/report states for visible cloud posts (lightweight)
      cloudPosts.slice(0, 15).forEach((cp) => {
        void checkMyPostReactions(cp.id).then((res) => {
          if (res.liked) setLikedMap((p) => (p[cp.id] ? p : { ...p, [cp.id]: true }));
          if (res.reported) setReportedMap((p) => (p[cp.id] ? p : { ...p, [cp.id]: true }));
        });
      });
    });
    return () => unsub();
  }, [open]);

  // Subscribe to comments when a post's comments drawer is open
  useEffect(() => {
    if (!commentPost) {
      setComments([]);
      return;
    }
    if (commentPost.localOnly) {
      setComments([]);
      return;
    }
    const unsub = subscribeSocialPostComments(commentPost.id, (list) => {
      setComments(list);
    });
    return () => unsub();
  }, [commentPost]);

  const handleLoadedMedia = useCallback((postId: string, url: string) => {
    setLoadedMediaMap((prev) => (prev[postId] === url ? prev : { ...prev, [postId]: url }));
  }, []);

  const handlePickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const isVid = f.type.startsWith('video/');
    if (isVid && f.size > MAX_VIDEO_BYTES) {
      onToast('El video es muy pesado. Usa un clip de hasta 2.4 MB.');
      e.target.value = '';
      return;
    }
    if (isVid && draftKind !== 'video' && draftKind !== 'reel') {
      setDraftKind('reel');
    } else if (!isVid && (draftKind === 'video' || draftKind === 'reel')) {
      setDraftKind('photo');
    }
    setDraftFile(f);
    const reader = new FileReader();
    reader.onload = () => setDraftPreview(String(reader.result || ''));
    reader.readAsDataURL(f);
    e.target.value = '';
  };

  const resetComposer = () => {
    setDraftFile(null);
    setDraftPreview('');
    setDraftCaption('');
    setMemeTopText('');
    setMemeBottomText('');
    setComposerOpen(false);
  };

  const handlePublish = async () => {
    if (publishing) return;
    const caption = draftCaption.trim();
    if (!draftFile && !caption) {
      onToast('Agrega una imagen, video o escribe un texto.');
      return;
    }
    setPublishing(true);
    try {
      let mediaData = '';
      let mediaMime = '';
      if (draftFile) {
        if (draftFile.type.startsWith('video/')) {
          mediaData = draftPreview;
          mediaMime = draftFile.type;
        } else {
          mediaData = await compressImageWithMemeText(
            draftFile,
            draftKind === 'meme' ? memeTopText : '',
            draftKind === 'meme' ? memeBottomText : ''
          );
          mediaMime = mediaData.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
        }
      }

      const id = `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const post: SocialPost = {
        id,
        kind: draftKind,
        caption,
        authorId: CLIENT_ID,
        authorName: myName || myProfile.name || 'Usuario',
        authorAvatar: myProfile.avatarData && myProfile.avatarData.length <= 27000 ? myProfile.avatarData : '',
        authorVerified: Boolean(myProfile.isVerified),
        authorCreator: Boolean(myProfile.isCreator),
        mediaMime,
        mediaData,
        chunkCount: mediaData ? Math.ceil(mediaData.length / 60000) : 0,
        likeCount: 0,
        commentCount: 0,
        shareCount: 0,
        reportCount: 0,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      const res = await publishSocialPostToFirestore(post);
      if (res === 'too_large') {
        onToast('Archivo demasiado grande para publicar. Prueba uno más corto.');
        setPublishing(false);
        return;
      }

      if (res === 'local-only') {
        post.localOnly = true;
      }
      setPosts((prev) => {
        const next = [post, ...prev.filter((p) => p.id !== post.id)];
        FinoDB.setKV(FEED_CACHE_KEY, next.slice(0, 35)).catch(() => {});
        return next;
      });
      if (mediaData) {
        setLoadedMediaMap((prev) => ({ ...prev, [post.id]: mediaData }));
      }
      resetComposer();
      onToast(res === 'synced' ? '¡Publicado en el Muro!' : 'Publicado en modo local');
      if (post.kind === 'reel') setViewMode('reels');
    } catch {
      onToast('No se pudo publicar. Intenta de nuevo.');
    } finally {
      setPublishing(false);
    }
  };

  const handleToggleLike = async (post: SocialPost) => {
    const currentlyLiked = Boolean(likedMap[post.id]);
    const nextLiked = !currentlyLiked;
    const nextLikedMap = { ...likedMap, [post.id]: nextLiked };
    setLikedMap(nextLikedMap);
    saveLocalReactions(nextLikedMap, reportedMap);

    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? { ...p, likeCount: Math.max(0, p.likeCount + (nextLiked ? 1 : -1)) }
          : p
      )
    );
    if (!post.localOnly) {
      const ok = await toggleSocialPostLikeInFirestore(
        post.id,
        myName || myProfile.name || 'Usuario',
        nextLiked
      );
      if (!ok) {
        // Keep optimistic UI cleanly if offline
      }
    }
  };

  const handleShare = async (post: SocialPost) => {
    const shareText = `${post.authorName} en FinoMessage (${KIND_LABELS[post.kind]}): ${
      post.caption || '¡Mira esta publicación!'
    }`;
    setPosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, shareCount: p.shareCount + 1 } : p))
    );
    if (!post.localOnly) {
      void incrementSocialPostShareInFirestore(post.id);
    }
    if (onShareToChat) {
      onShareToChat({ ...post, mediaData: post.mediaData || loadedMediaMap[post.id] || '' });
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: 'FinoMessage', text: shareText });
        return;
      } catch {
        // fallback clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      onToast('Publicación copiada para compartir');
    } catch {
      onToast('Listo para compartir');
    }
  };

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentPost || sendingComment) return;
    const clean = commentDraft.trim();
    if (!clean) return;
    setSendingComment(true);
    const id = `cm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      const ok = await addSocialPostCommentToFirestore(commentPost.id, {
        id,
        authorId: CLIENT_ID,
        authorName: myName || myProfile.name || 'Usuario',
        authorAvatar:
          myProfile.avatarData && myProfile.avatarData.length <= 27000
            ? myProfile.avatarData
            : '',
        text: clean,
      });
      if (!ok) {
        setComments((prev) => [
          ...prev,
          {
            id,
            postId: commentPost.id,
            authorId: CLIENT_ID,
            authorName: myName || myProfile.name || 'Usuario',
            text: clean,
            createdAt: Date.now(),
          },
        ]);
      }
      setCommentDraft('');
      setPosts((prev) =>
        prev.map((p) => (p.id === commentPost.id ? { ...p, commentCount: p.commentCount + 1 } : p))
      );
    } finally {
      setSendingComment(false);
    }
  };

  const handleSubmitReport = async () => {
    if (!reportPost || submittingReport) return;
    setSubmittingReport(true);
    try {
      const res = reportPost.localOnly
        ? 'local-only'
        : await reportSocialPostInFirestore(
            reportPost.id,
            myName || myProfile.name || 'Usuario',
            reportReason,
            reportDetails
          );
      if (res === 'already') {
        onToast('Ya denunciaste esta publicación.');
      } else {
        const nextReported = { ...reportedMap, [reportPost.id]: true };
        setReportedMap(nextReported);
        saveLocalReactions(likedMap, nextReported);
        setPosts((prev) =>
          prev.map((p) => (p.id === reportPost.id ? { ...p, reportCount: p.reportCount + 1 } : p))
        );
        onToast('Denuncia enviada. Gracias por cuidar la comunidad.');
      }
      setReportPost(null);
      setReportDetails('');
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleDeletePost = async (post: SocialPost) => {
    setPosts((prev) => {
      const next = prev.filter((p) => p.id !== post.id);
      FinoDB.setKV(FEED_CACHE_KEY, next.slice(0, 35)).catch(() => {});
      return next;
    });
    if (!post.localOnly) {
      await deleteSocialPostFromFirestore(post.id);
    }
    onToast('Publicación eliminada');
  };

  const filteredPosts = useMemo(() => {
    if (filterKind === 'all') return posts;
    return posts.filter((p) => p.kind === filterKind);
  }, [posts, filterKind]);

  const reelPosts = useMemo(() => {
    const vids = posts.filter((p) => p.kind === 'reel' || p.kind === 'video');
    return vids.length > 0 ? vids : posts.filter((p) => p.mediaData || (p.chunkCount || 0) > 0);
  }, [posts]);

  if (!open) return null;

  return (
    <div className="fb-overlay" role="dialog" aria-modal="true" aria-label="Muro y Reels">
      {/* Top App Bar */}
      <header className="fb-topbar">
        <div className="fb-topbar-left">
          <h2 className="fb-title">Muro</h2>
          <div className="fb-mode-switch" role="tablist" aria-label="Modo de vista">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'feed'}
              className={`fb-mode-btn${viewMode === 'feed' ? ' active' : ''}`}
              onClick={() => setViewMode('feed')}
            >
              Feed
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'reels'}
              className={`fb-mode-btn${viewMode === 'reels' ? ' active' : ''}`}
              onClick={() => setViewMode('reels')}
            >
              Reels
            </button>
          </div>
        </div>

        <div className="fb-topbar-right">
          <button
            type="button"
            className="fb-create-top-btn"
            onClick={() => {
              if (viewMode === 'reels') setDraftKind('reel');
              setComposerOpen(true);
            }}
          >
            + Publicar
          </button>
          <button
            type="button"
            className="icon-circle-btn glass-interactive"
            aria-label="Cerrar muro"
            onClick={onClose}
          >
            <svg viewBox="0 0 24 24">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </header>

      {/* FEED VIEW (Facebook-style) */}
      {viewMode === 'feed' && (
        <div className="fb-feed-scroll">
          {/* Quick Facebook-style "What's on your mind" box */}
          <div className="fb-composer-bar">
            <MiniAvatar profile={myProfile} size={40} innerBorderNone />
            <button
              type="button"
              className="fb-composer-fake-input"
              onClick={() => {
                setDraftKind('meme');
                setComposerOpen(true);
              }}
            >
              ¿Qué meme, foto o reel quieres publicar?
            </button>
          </div>

          <div className="fb-quick-type-row">
            {(
              [
                { id: 'meme', label: '😂 Meme' },
                { id: 'photo', label: '🖼️ Foto' },
                { id: 'video', label: '🎬 Video' },
                { id: 'reel', label: '⚡ Reel' },
              ] as const
            ).map((it) => (
              <button
                key={it.id}
                type="button"
                className="fb-quick-type-btn"
                onClick={() => {
                  setDraftKind(it.id);
                  setComposerOpen(true);
                }}
              >
                {it.label}
              </button>
            ))}
          </div>

          {/* Filter Chips */}
          <div className="fb-filter-row" role="tablist" aria-label="Filtrar publicaciones">
            {(
              [
                { id: 'all', label: 'Todo' },
                { id: 'meme', label: 'Memes' },
                { id: 'photo', label: 'Fotos' },
                { id: 'video', label: 'Videos' },
                { id: 'reel', label: 'Reels' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filterKind === f.id}
                className={`fb-filter-chip${filterKind === f.id ? ' active' : ''}`}
                onClick={() => setFilterKind(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Feed Cards */}
          {filteredPosts.length === 0 ? (
            <div className="fb-empty">
              <strong>Aún no hay publicaciones aquí</strong>
              <p>Sé el primero en subir un meme, foto, video o reel para la comunidad.</p>
              <button
                type="button"
                className="fb-create-top-btn"
                onClick={() => setComposerOpen(true)}
              >
                + Crear primera publicación
              </button>
            </div>
          ) : (
            filteredPosts.map((post) => {
              const isMine = post.authorId === CLIENT_ID || Boolean(myProfile.isCreator);
              const liked = Boolean(likedMap[post.id]);
              const reported = Boolean(reportedMap[post.id]);
              return (
                <article key={post.id} className="fb-post-card">
                  <div className="fb-post-head">
                    <MiniAvatar
                      profile={{
                        clientId: post.authorId,
                        name: post.authorName,
                        avatarData: post.authorAvatar || '',
                        framePreset: 'none',
                      }}
                      size={40}
                      innerBorderNone
                    />
                    <div className="fb-post-author">
                      <strong>
                        {post.authorName}
                        <VerifiedBadge
                          isVerified={post.authorVerified}
                          isCreator={post.authorCreator}
                          size={14}
                        />
                      </strong>
                      <span>
                        {formatRelative(post.createdAt)} ·{' '}
                        <em className={`fb-kind-pill ${post.kind}`}>{KIND_LABELS[post.kind]}</em>
                      </span>
                    </div>
                    {isMine && (
                      <button
                        type="button"
                        className="fb-del-btn"
                        aria-label="Eliminar publicación"
                        onClick={() => handleDeletePost(post)}
                      >
                        🗑
                      </button>
                    )}
                  </div>

                  {post.caption && <p className="fb-post-caption">{post.caption}</p>}

                  {(post.mediaData || (post.chunkCount || 0) > 0) && (
                    <PostMedia
                      post={post}
                      muted={false}
                      onLoadedMedia={handleLoadedMedia}
                      onOpenLightbox={(url, cap) => setLightbox({ url, caption: cap })}
                    />
                  )}

                  <div className="fb-post-stats">
                    <span>👍 {post.likeCount}</span>
                    <span>
                      {post.commentCount} comentario{post.commentCount === 1 ? '' : 's'} ·{' '}
                      {post.shareCount} compartido{post.shareCount === 1 ? '' : 's'}
                    </span>
                  </div>

                  <div className="fb-post-actions">
                    <button
                      type="button"
                      className={`fb-action-btn${liked ? ' liked' : ''}`}
                      onClick={() => handleToggleLike(post)}
                    >
                      <span>{liked ? '❤️' : '👍'}</span>
                      <span>Me gusta</span>
                    </button>
                    <button
                      type="button"
                      className="fb-action-btn"
                      onClick={() => setCommentPost(post)}
                    >
                      <span>💬</span>
                      <span>Comentar</span>
                    </button>
                    <button
                      type="button"
                      className="fb-action-btn"
                      onClick={() => handleShare(post)}
                    >
                      <span>↗</span>
                      <span>Compartir</span>
                    </button>
                    <button
                      type="button"
                      className={`fb-action-btn${reported ? ' reported' : ''}`}
                      onClick={() => setReportPost(post)}
                    >
                      <span>🚩</span>
                      <span>{reported ? 'Denunciado' : 'Denunciar'}</span>
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* REELS VIEW (Full-height vertical snap player) */}
      {viewMode === 'reels' && (
        <div className="fb-reels-snap">
          <button
            type="button"
            className="fb-reel-mute-btn"
            onClick={() => setReelsMuted((m) => !m)}
            aria-label={reelsMuted ? 'Activar sonido' : 'Silenciar'}
          >
            {reelsMuted ? '🔇' : '🔊'}
          </button>

          {reelPosts.length === 0 ? (
            <div className="fb-empty reel-empty">
              <strong>Aún no hay Reels</strong>
              <p>Sube un video corto vertical para empezar los Reels de la comunidad.</p>
              <button
                type="button"
                className="fb-create-top-btn"
                onClick={() => {
                  setDraftKind('reel');
                  setComposerOpen(true);
                }}
              >
                + Subir mi primer Reel
              </button>
            </div>
          ) : (
            reelPosts.map((post) => {
              const liked = Boolean(likedMap[post.id]);
              const reported = Boolean(reportedMap[post.id]);
              return (
                <section key={post.id} className="fb-reel-slide">
                  <PostMedia
                    post={post}
                    isReel
                    muted={reelsMuted}
                    onLoadedMedia={handleLoadedMedia}
                    onOpenLightbox={(url, cap) => setLightbox({ url, caption: cap })}
                  />
                  <div className="fb-reel-scrim" aria-hidden="true" />

                  <div className="fb-reel-rail">
                    <button
                      type="button"
                      className={`fb-reel-rail-btn${liked ? ' liked' : ''}`}
                      onClick={() => handleToggleLike(post)}
                    >
                      <span>{liked ? '❤️' : '👍'}</span>
                      <small>{post.likeCount}</small>
                    </button>
                    <button
                      type="button"
                      className="fb-reel-rail-btn"
                      onClick={() => setCommentPost(post)}
                    >
                      <span>💬</span>
                      <small>{post.commentCount}</small>
                    </button>
                    <button
                      type="button"
                      className="fb-reel-rail-btn"
                      onClick={() => handleShare(post)}
                    >
                      <span>↗</span>
                      <small>{post.shareCount}</small>
                    </button>
                    <button
                      type="button"
                      className={`fb-reel-rail-btn${reported ? ' reported' : ''}`}
                      onClick={() => setReportPost(post)}
                    >
                      <span>🚩</span>
                      <small>{reported ? 'OK' : 'Den.'}</small>
                    </button>
                  </div>

                  <div className="fb-reel-info">
                    <div className="fb-reel-author">
                      <MiniAvatar
                        profile={{
                          clientId: post.authorId,
                          name: post.authorName,
                          avatarData: post.authorAvatar || '',
                          framePreset: 'none',
                        }}
                        size={36}
                        innerBorderNone
                      />
                      <strong>
                        {post.authorName}
                        <VerifiedBadge
                          isVerified={post.authorVerified}
                          isCreator={post.authorCreator}
                          size={14}
                        />
                      </strong>
                      <span className={`fb-kind-pill ${post.kind}`}>{KIND_LABELS[post.kind]}</span>
                    </div>
                    {post.caption && <p>{post.caption}</p>}
                  </div>
                </section>
              );
            })
          )}
        </div>
      )}

      {/* CREATE POST COMPOSER MODAL */}
      {composerOpen && (
        <div
          className="fb-submodal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) resetComposer();
          }}
        >
          <div className="fb-submodal-card">
            <div className="sheet-header">
              <h3 className="sheet-title">Nueva publicación</h3>
              <button
                type="button"
                className="icon-circle-btn glass-interactive"
                onClick={resetComposer}
                aria-label="Cerrar"
              >
                <svg viewBox="0 0 24 24">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div className="fb-filter-row" style={{ marginBottom: 10 }}>
              {(['meme', 'photo', 'video', 'reel'] as SocialPostKind[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  className={`fb-filter-chip${draftKind === k ? ' active' : ''}`}
                  onClick={() => setDraftKind(k)}
                >
                  {KIND_LABELS[k]}
                </button>
              ))}
            </div>

            <input
              ref={fileRef}
              type="file"
              accept={draftKind === 'video' || draftKind === 'reel' ? 'video/*' : 'image/*,video/*'}
              style={{ display: 'none' }}
              onChange={handlePickFile}
            />

            <button
              type="button"
              className="fb-upload-zone"
              onClick={() => fileRef.current?.click()}
            >
              {draftPreview ? (
                draftFile?.type.startsWith('video/') ? (
                  <video src={draftPreview} className="fb-upload-preview" muted playsInline controls />
                ) : (
                  <div className="fb-meme-preview-wrap">
                    <img src={draftPreview} alt="Vista previa" className="fb-upload-preview" />
                    {draftKind === 'meme' && memeTopText.trim() && (
                      <span className="fb-meme-preview-text top">{memeTopText.toUpperCase()}</span>
                    )}
                    {draftKind === 'meme' && memeBottomText.trim() && (
                      <span className="fb-meme-preview-text bottom">
                        {memeBottomText.toUpperCase()}
                      </span>
                    )}
                  </div>
                )
              ) : (
                <span>
                  {draftKind === 'video' || draftKind === 'reel'
                    ? '🎬 Toca para elegir video (máx. 2.4 MB)'
                    : '🖼️ Toca para elegir imagen o meme'}
                </span>
              )}
            </button>

            {draftKind === 'meme' && draftPreview && !draftFile?.type.startsWith('video/') && (
              <div className="fb-meme-inputs">
                <input
                  type="text"
                  className="glass-input"
                  placeholder="Texto arriba del meme (opcional)"
                  maxLength={60}
                  value={memeTopText}
                  onChange={(e) => setMemeTopText(e.target.value)}
                />
                <input
                  type="text"
                  className="glass-input"
                  placeholder="Texto abajo del meme (opcional)"
                  maxLength={60}
                  value={memeBottomText}
                  onChange={(e) => setMemeBottomText(e.target.value)}
                />
              </div>
            )}

            <textarea
              className="glass-input fb-caption-input"
              placeholder="Escribe una descripción, chiste o comentario…"
              maxLength={600}
              rows={3}
              value={draftCaption}
              onChange={(e) => setDraftCaption(e.target.value)}
            />

            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button
                type="button"
                className="btn-secondary-glass"
                style={{ flex: 1 }}
                onClick={resetComposer}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-primary-glass"
                style={{ flex: 2 }}
                disabled={publishing}
                onClick={handlePublish}
              >
                {publishing ? 'Publicando…' : `Publicar ${KIND_LABELS[draftKind]}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* COMMENTS DRAWER */}
      {commentPost && (
        <div
          className="fb-submodal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCommentPost(null);
          }}
        >
          <div className="fb-submodal-card comments">
            <div className="sheet-header">
              <h3 className="sheet-title">Comentarios</h3>
              <button
                type="button"
                className="icon-circle-btn glass-interactive"
                onClick={() => setCommentPost(null)}
                aria-label="Cerrar comentarios"
              >
                <svg viewBox="0 0 24 24">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div className="fb-comments-list">
              {comments.length === 0 ? (
                <p className="fb-comments-empty">Sé el primero en comentar esta publicación.</p>
              ) : (
                comments.map((cm) => {
                  const canDel = cm.authorId === CLIENT_ID || Boolean(myProfile.isCreator);
                  return (
                    <div key={cm.id} className="fb-comment-row">
                      <MiniAvatar
                        profile={{
                          clientId: cm.authorId,
                          name: cm.authorName,
                          avatarData: cm.authorAvatar || '',
                          framePreset: 'none',
                        }}
                        size={32}
                        innerBorderNone
                      />
                      <div className="fb-comment-bubble">
                        <strong>{cm.authorName}</strong>
                        <p>{cm.text}</p>
                        <span>{formatRelative(cm.createdAt)}</span>
                      </div>
                      {canDel && (
                        <button
                          type="button"
                          className="fb-del-btn sm"
                          aria-label="Borrar comentario"
                          onClick={() => {
                            setComments((prev) => prev.filter((c) => c.id !== cm.id));
                            setPosts((prev) =>
                              prev.map((p) =>
                                p.id === commentPost.id
                                  ? { ...p, commentCount: Math.max(0, p.commentCount - 1) }
                                  : p
                              )
                            );
                            void deleteSocialPostCommentFromFirestore(commentPost.id, cm.id);
                          }}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <form className="fb-comment-form" onSubmit={handleSendComment}>
              <input
                type="text"
                className="glass-input"
                placeholder="Escribe un comentario…"
                maxLength={500}
                value={commentDraft}
                onChange={(e) => setCommentDraft(e.target.value)}
              />
              <button
                type="submit"
                className="fb-create-top-btn"
                disabled={sendingComment || !commentDraft.trim()}
              >
                Enviar
              </button>
            </form>
          </div>
        </div>
      )}

      {/* REPORT MODAL */}
      {reportPost && (
        <div
          className="fb-submodal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReportPost(null);
          }}
        >
          <div className="fb-submodal-card">
            <div className="sheet-header">
              <h3 className="sheet-title">🚩 Denunciar publicación</h3>
              <button
                type="button"
                className="icon-circle-btn glass-interactive"
                onClick={() => setReportPost(null)}
                aria-label="Cerrar"
              >
                <svg viewBox="0 0 24 24">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <p className="fb-report-sub">
              Elige el motivo por el cual denuncias la publicación de{' '}
              <strong>{reportPost.authorName}</strong>.
            </p>
            <div className="fb-report-reasons">
              {REPORT_REASONS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={`fb-report-reason-btn${reportReason === r.id ? ' active' : ''}`}
                  onClick={() => setReportReason(r.id)}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <textarea
              className="glass-input fb-caption-input"
              placeholder="Detalles adicionales (opcional)"
              maxLength={240}
              rows={2}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button
                type="button"
                className="btn-secondary-glass"
                style={{ flex: 1 }}
                onClick={() => setReportPost(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="fb-report-submit-btn"
                style={{ flex: 1 }}
                disabled={submittingReport}
                onClick={handleSubmitReport}
              >
                {submittingReport ? 'Enviando…' : 'Enviar denuncia'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* IMAGE LIGHTBOX */}
      {lightbox && (
        <div className="fb-lightbox" onClick={() => setLightbox(null)}>
          <img src={lightbox.url} alt={lightbox.caption} />
          {lightbox.caption && <p>{lightbox.caption}</p>}
          <button type="button" className="fb-lightbox-close" onClick={() => setLightbox(null)}>
            ✕
          </button>
        </div>
      )}
    </div>
  );
};
