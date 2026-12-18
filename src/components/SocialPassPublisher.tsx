import { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  ExternalLink,
  Film,
  Link2,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  PassMediaPost,
  SiteSettings,
  SocialLinks,
  SocialPlatformId,
  TransmissionType,
} from '../types';
import { getPassMedia, savePassMedia } from '../lib/mediaDb';
import { getNextPassSequenceNumber, sortPassPostsInSequence } from '../lib/passGalleryOrder';
import { sanitizeInput, sanitizeUrl } from '../lib/sanitize';
import {
  buildFullPostCaption,
  DEFAULT_PASS_HASHTAGS,
  generatePassCaption,
  getPlatformPostUrl,
  SOCIAL_PLATFORMS,
  triggerNativeShare,
} from '../lib/socialShare';
import { SocialIcon } from './SocialIcons';

interface SocialPassPublisherProps {
  settings: SiteSettings;
  onUpdateSettings: (patch: Partial<SiteSettings>) => void;
  posts: PassMediaPost[];
  onAddPost: (post: PassMediaPost) => void;
  onMarkPlatformShared: (postId: string, platform: SocialPlatformId) => void;
  onDeletePost: (post: PassMediaPost) => void;
  onJumpToRebrander: () => void;
}

const TEST_CENTRES = [
  'Coventry DTC (Bayton Road)',
  'Warwick (Wedgnock House) DTC',
  'Nuneaton DTC (Vernons Lane)',
  'Bedworth / Local Route',
];

const ALL_PLATFORM_IDS: SocialPlatformId[] = SOCIAL_PLATFORMS.map((p) => p.id);

export function SocialPassPublisher({
  settings,
  onUpdateSettings,
  posts,
  onAddPost,
  onMarkPlatformShared,
  onDeletePost,
  onJumpToRebrander,
}: SocialPassPublisherProps) {
  const orderedPosts = sortPassPostsInSequence(posts);
  const nextSuggestedSequence = getNextPassSequenceNumber(orderedPosts);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [passNumberInput, setPassNumberInput] = useState('');
  const [learnerName, setLearnerName] = useState('');
  const [testCentre, setTestCentre] = useState(TEST_CENTRES[0]);
  const [transmission, setTransmission] = useState<TransmissionType>('Manual');
  const [resultBadge, setResultBadge] = useState('Passed 1st time · 2 minors');
  const [caption, setCaption] = useState('');
  const [hashtags, setHashtags] = useState(DEFAULT_PASS_HASHTAGS);
  const [selectedPlatforms, setSelectedPlatforms] = useState<SocialPlatformId[]>(ALL_PLATFORM_IDS);
  const [publishing, setPublishing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);

  // Active post ready for 1-tap broadcasting
  const [activeSharePostId, setActiveSharePostId] = useState<string | null>(null);
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const [linksSavedNote, setLinksSavedNote] = useState(false);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    async function loadThumbs() {
      const next: Record<string, string> = {};
      for (const post of orderedPosts) {
        if (post.imageUrl) continue;
        const blob = await getPassMedia(post.mediaKey);
        if (cancelled) return;
        if (blob) {
          const url = URL.createObjectURL(blob);
          created.push(url);
          next[post.mediaKey] = url;
        }
      }
      if (!cancelled) setThumbUrls(next);
    }
    void loadThumbs();
    return () => {
      cancelled = true;
      for (const u of created) URL.revokeObjectURL(u);
    };
  }, [posts]);

  const activeSharePost = orderedPosts.find((p) => p.id === activeSharePostId) ?? null;

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
      setStatusMessage({ type: 'err', text: 'Please select a photo (JPG/PNG/WebP) or video (MP4/WebM/MOV).' });
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setStatusMessage(null);
    e.target.value = '';
  }

  function handleAutoCaption() {
    setCaption(
      generatePassCaption({
        learnerName,
        testCentre,
        transmission,
        resultBadge,
        phoneNumber: settings.phoneNumber,
        leadInstructorName: settings.leadInstructorName,
        canonicalUrl: settings.canonicalUrl,
      })
    );
  }

  function togglePlatform(id: SocialPlatformId) {
    setSelectedPlatforms((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function updateSocialLink(key: keyof SocialLinks, value: string, validateOnBlur = false) {
    const cleaned = sanitizeInput(value, 240);
    const nextVal = validateOnBlur
      ? cleaned.trim() === ''
        ? ''
        : sanitizeUrl(cleaned, settings.socialLinks[key] || '')
      : cleaned;
    onUpdateSettings({
      socialLinks: {
        ...settings.socialLinks,
        [key]: nextVal,
      },
      ...(key === 'google' && nextVal ? { googleReviewsUrl: nextVal } : {}),
    });
    if (validateOnBlur) {
      setLinksSavedNote(true);
      window.setTimeout(() => setLinksSavedNote(false), 1800);
    }
  }

  async function fireWebhookIfConfigured(post: PassMediaPost): Promise<'none' | 'sent' | 'failed'> {
    const rawWebhook = settings.socialLinks.webhookUrl.trim();
    if (!rawWebhook) return 'none';
    const safeWebhook = sanitizeUrl(rawWebhook, '');
    if (!safeWebhook.startsWith('https://')) return 'failed';

    try {
      const res = await fetch(safeWebhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand: 'IGNITE DRIVING ACADEMY',
          leadInstructor: settings.leadInstructorName,
          phoneNumber: settings.phoneNumber,
          websiteUrl: `${settings.canonicalUrl}#gallery`,
          postId: post.id,
          mediaType: post.mediaType,
          fileName: post.fileName,
          learnerName: post.learnerName,
          testCentre: post.testCentre,
          transmission: post.transmission,
          resultBadge: post.resultBadge,
          caption: post.caption,
          hashtags: post.hashtags,
          fullText: buildFullPostCaption(post),
          platforms: post.platforms,
          publishedAt: new Date().toISOString(),
        }),
      });
      return res.ok ? 'sent' : 'failed';
    } catch {
      return 'failed';
    }
  }

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) {
      setStatusMessage({ type: 'err', text: 'Choose a pass photo or video first.' });
      return;
    }
    const cleanName = sanitizeInput(learnerName, 80).trim();
    if (!cleanName) {
      setStatusMessage({ type: 'err', text: 'Enter the learner’s name (e.g. Aisha K.).' });
      return;
    }

    setPublishing(true);
    setStatusMessage(null);
    try {
      const id = `pass-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const mediaKey = `media-${id}`;
      await savePassMedia(mediaKey, selectedFile);

      const finalCaption =
        sanitizeInput(caption, 1000).trim() ||
        generatePassCaption({
          learnerName: cleanName,
          testCentre,
          transmission,
          resultBadge,
          phoneNumber: settings.phoneNumber,
          leadInstructorName: settings.leadInstructorName,
          canonicalUrl: settings.canonicalUrl,
        });

      const parsedSeq = Number(passNumberInput.trim());
      const resolvedPassNumber =
        Number.isFinite(parsedSeq) && parsedSeq > 0 ? Math.floor(parsedSeq) : undefined;

      const newPost: PassMediaPost = {
        id,
        ...(resolvedPassNumber ? { passNumber: resolvedPassNumber } : {}),
        mediaType: selectedFile.type.startsWith('video/') ? 'video' : 'image',
        mimeType: selectedFile.type,
        fileName: selectedFile.name,
        mediaKey,
        learnerName: cleanName,
        testCentre,
        transmission,
        resultBadge:
          sanitizeInput(resultBadge, 48).trim() ||
          (resolvedPassNumber ? `PASS #${resolvedPassNumber}` : 'Passed DVSA Test'),
        caption: finalCaption,
        hashtags: sanitizeInput(hashtags, 400).trim(),
        dateLabel: new Date().toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }),
        platforms: selectedPlatforms.length > 0 ? selectedPlatforms : ALL_PLATFORM_IDS,
        sharedPlatforms: [],
      };

      try {
        await navigator.clipboard.writeText(buildFullPostCaption(newPost));
      } catch {
        // Ignore clipboard denial
      }

      const webhookResult = await fireWebhookIfConfigured(newPost);
      if (webhookResult === 'sent') {
        newPost.webhookSent = true;
      }

      onAddPost(newPost);
      setActiveSharePostId(newPost.id);
      setSelectedFile(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      setPassNumberInput('');
      setLearnerName('');
      setCaption('');

      if (webhookResult === 'sent') {
        setStatusMessage({
          type: 'ok',
          text: `Published ${cleanName}'s pass to your website gallery, copied the caption, and triggered your auto-post webhook.`,
        });
      } else if (webhookResult === 'failed') {
        setStatusMessage({
          type: 'warn',
          text: `Published ${cleanName}'s pass to your website gallery and copied the caption. Your webhook URL could not be reached — check that it allows HTTPS POST requests, or use the 1-tap share buttons below.`,
        });
      } else {
        setStatusMessage({
          type: 'ok',
          text: `Published ${cleanName}'s pass to your website gallery and copied the caption. Tap “One-Tap Share to Phone Apps” or any platform button below to post.`,
        });
      }
    } catch {
      setStatusMessage({
        type: 'err',
        text: 'Could not save this file in browser storage. Try a smaller photo or video clip.',
      });
    } finally {
      setPublishing(false);
    }
  }

  async function handleOneTapNativeShare(post: PassMediaPost) {
    const fullText = buildFullPostCaption(post);
    let blob: Blob | null = await getPassMedia(post.mediaKey);
    if (!blob && post.imageUrl) {
      try {
        const resp = await fetch(post.imageUrl);
        if (resp.ok) blob = await resp.blob();
      } catch {
        blob = null;
      }
    }
    const file = blob
      ? new File([blob], post.fileName || `ignite-pass.${post.mediaType === 'video' ? 'mp4' : 'jpg'}`, {
          type: post.mimeType || blob.type,
        })
      : null;

    const outcome = await triggerNativeShare({
      title: `${post.learnerName} passed with IGNITE DRIVING ACADEMY`,
      text: fullText,
      url: settings.canonicalUrl,
      file,
    });

    if (outcome === 'shared-with-file') {
      setStatusMessage({
        type: 'ok',
        text: `Opened share sheet with ${post.learnerName}'s ${post.mediaType} attached and caption copied.`,
      });
    } else if (outcome === 'shared-text') {
      setStatusMessage({
        type: 'ok',
        text: 'Opened share sheet with your caption and website link.',
      });
    } else if (outcome === 'copied') {
      setStatusMessage({
        type: 'ok',
        text: 'Caption & hashtags copied! Desktop browsers do not include a phone share sheet — use the platform buttons below and paste (Ctrl+V / Cmd+V).',
      });
    }
  }

  async function handleCopyActive(post: PassMediaPost) {
    try {
      await navigator.clipboard.writeText(buildFullPostCaption(post));
      setCopiedCaption(true);
      window.setTimeout(() => setCopiedCaption(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  const isVideoPreview = Boolean(selectedFile?.type.startsWith('video/'));

  return (
    <div className="space-y-6">
      {/* Ready-to-Share 1-Click Broadcast Banner */}
      {activeSharePost && (
        <div className="bg-[#0F276F] text-white rounded-xl p-5 sm:p-6 space-y-4 border border-[#1B43B8]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#F59E0B]">
                Live in Pass Gallery · Ready to Broadcast
              </p>
              <h3 className="text-lg font-bold mt-0.5">
                Share {activeSharePost.learnerName}&apos;s pass {activeSharePost.mediaType} across your platforms
              </h3>
              <p className="text-xs text-slate-200 mt-1">
                Caption and hashtags are already copied to your clipboard. On your phone, tap the amber button to attach the {activeSharePost.mediaType} straight into Facebook, Instagram, TikTok, YouTube, WhatsApp, or Google.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSharePostId(null)}
              className="text-xs text-slate-300 hover:text-white underline"
            >
              Dismiss
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleOneTapNativeShare(activeSharePost)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-950 bg-[#F59E0B] hover:bg-[#fbbf24] rounded-lg transition-colors whitespace-nowrap"
            >
              <Share2 className="w-4 h-4" aria-hidden="true" />
              One-Tap Share to Phone Apps
            </button>
            <button
              type="button"
              onClick={() => void handleCopyActive(activeSharePost)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-white bg-white/15 hover:bg-white/25 rounded-lg transition-colors whitespace-nowrap"
            >
              {copiedCaption ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCaption ? 'Caption Copied' : 'Copy Caption & Hashtags'}
            </button>
          </div>

          <div className="pt-3 border-t border-white/15">
            <p className="text-[11px] text-slate-300 mb-2">
              Quick post launchers (opens each platform in a new tab with text pre-filled where supported):
            </p>
            <div className="flex flex-wrap gap-2">
              {SOCIAL_PLATFORMS.filter((p) => activeSharePost.platforms.includes(p.id)).map((platform) => {
                const done = activeSharePost.sharedPlatforms.includes(platform.id);
                return (
                  <a
                    key={platform.id}
                    href={getPlatformPostUrl(
                      platform.id,
                      settings,
                      buildFullPostCaption(activeSharePost)
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onMarkPlatformShared(activeSharePost.id, platform.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${platform.accentClass}`}
                  >
                    <SocialIcon platform={platform.id} className="w-3.5 h-3.5" />
                    <span>{platform.postActionLabel}</span>
                    {done ? (
                      <Check className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <ExternalLink className="w-3 h-3 opacity-80" aria-hidden="true" />
                    )}
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Upload & Compose Pass Photo / Video */}
      <form
        onSubmit={(e) => void handlePublish(e)}
        className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Upload Learner Pass Photo or Video
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Publishes immediately to the public Pass Photo &amp; Video Gallery and prepares a 1-click multi-platform share pack.
            </p>
          </div>
          <button
            type="button"
            onClick={onJumpToRebrander}
            className="text-xs font-medium text-[#1B43B8] hover:underline whitespace-nowrap"
          >
            Rebrand old car signs first →
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* File Dropzone & Preview */}
          <div className="lg:col-span-5 space-y-3">
            <label className="block border-2 border-dashed border-slate-300 hover:border-[#1B43B8] rounded-xl p-4 bg-[#F7F8FB] cursor-pointer transition-colors">
              {previewUrl ? (
                <div className="aspect-[4/3] bg-slate-950 rounded-lg overflow-hidden">
                  {isVideoPreview ? (
                    <video
                      src={previewUrl}
                      controls
                      playsInline
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <img
                      src={previewUrl}
                      alt="Selected learner pass preview"
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
              ) : (
                <div className="aspect-[4/3] flex flex-col items-center justify-center text-center gap-2 px-4">
                  <div className="inline-flex items-center gap-2 text-[#1B43B8]">
                    <Camera className="w-6 h-6" aria-hidden="true" />
                    <Film className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-semibold text-slate-900">
                    Tap to choose pass photo or video
                  </p>
                  <p className="text-xs text-slate-500">
                    Supports JPG, PNG, WebP photos and MP4, WebM, or MOV pass clips.
                  </p>
                </div>
              )}
              <input
                type="file"
                accept="image/*,video/*"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
            {selectedFile && (
              <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                <span className="truncate font-mono">{selectedFile.name}</span>
                <span className="shrink-0 font-mono text-slate-400">
                  {(selectedFile.size / (1024 * 1024)).toFixed(1)} MB
                </span>
              </div>
            )}
          </div>

          {/* Caption, Learner Info & Platform Selection */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Pass # (Sequence)
                </label>
                <input
                  type="number"
                  min={1}
                  max={99999}
                  value={passNumberInput}
                  onChange={(e) => setPassNumberInput(e.target.value)}
                  placeholder={`e.g. ${nextSuggestedSequence}`}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Learner name
                </label>
                <input
                  type="text"
                  required
                  value={learnerName}
                  onChange={(e) => setLearnerName(e.target.value)}
                  placeholder="e.g. Aisha Khan"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Result badge
                </label>
                <input
                  type="text"
                  value={resultBadge}
                  onChange={(e) => setResultBadge(e.target.value)}
                  placeholder={`e.g. PASS #${nextSuggestedSequence} · First Attempt`}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Test centre
                </label>
                <select
                  value={testCentre}
                  onChange={(e) => setTestCentre(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  {TEST_CENTRES.map((centre) => (
                    <option key={centre} value={centre}>
                      {centre}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Transmission
                </label>
                <select
                  value={transmission}
                  onChange={(e) => setTransmission(e.target.value as TransmissionType)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value="Manual">Manual</option>
                  <option value="Automatic">Automatic</option>
                  <option value="Intensive">Intensive</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="text-xs font-medium text-slate-700">Social post caption</label>
                <button
                  type="button"
                  onClick={handleAutoCaption}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1B43B8] hover:underline"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  Auto-write pass caption
                </button>
              </div>
              <textarea
                rows={3}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Write a message celebrating the pass, or click Auto-write pass caption..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Hashtags</label>
              <input
                type="text"
                value={hashtags}
                onChange={(e) => setHashtags(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-medium text-slate-700">Target social platforms</span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedPlatforms(
                      selectedPlatforms.length === ALL_PLATFORM_IDS.length ? [] : ALL_PLATFORM_IDS
                    )
                  }
                  className="text-xs text-[#1B43B8] hover:underline"
                >
                  {selectedPlatforms.length === ALL_PLATFORM_IDS.length ? 'Clear all' : 'Select all'}
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {SOCIAL_PLATFORMS.map((platform) => {
                  const checked = selectedPlatforms.includes(platform.id);
                  return (
                    <button
                      key={platform.id}
                      type="button"
                      onClick={() => togglePlatform(platform.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        checked
                          ? 'bg-[#EEF2FC] border-[#1B43B8] text-[#0F276F]'
                          : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <SocialIcon platform={platform.id} className="w-3.5 h-3.5" />
                      {platform.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={publishing}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg transition-colors"
              >
                {publishing ? (
                  <Upload className="w-4 h-4 animate-pulse" aria-hidden="true" />
                ) : (
                  <Send className="w-4 h-4" aria-hidden="true" />
                )}
                {publishing ? 'Publishing...' : 'Publish to Gallery & Prepare 1-Click Share'}
              </button>
            </div>

            {statusMessage && (
              <p
                className={`text-xs leading-relaxed font-medium ${
                  statusMessage.type === 'ok'
                    ? 'text-emerald-700'
                    : statusMessage.type === 'warn'
                      ? 'text-amber-700'
                      : 'text-rose-700'
                }`}
              >
                {statusMessage.text}
              </p>
            )}
          </div>
        </div>
      </form>

      {/* Published Pass Posts Manager */}
      {orderedPosts.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-semibold text-slate-900">
            Published Pass Photos &amp; Videos ({orderedPosts.length} · Ordered in Sequence)
          </div>
          <div className="divide-y divide-slate-200">
            {orderedPosts.map((post) => {
              const thumbSrc = post.imageUrl || thumbUrls[post.mediaKey];
              return (
              <div
                key={post.id}
                className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-12 h-16 rounded-md overflow-hidden bg-slate-900 border border-slate-200 shrink-0 flex items-center justify-center">
                    {thumbSrc ? (
                      post.mediaType === 'video' ? (
                        <video
                          src={thumbSrc}
                          muted
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <img
                          src={thumbSrc}
                          alt={post.learnerName}
                          className="w-full h-full object-contain"
                        />
                      )
                    ) : (
                      <Film className="w-4 h-4 text-slate-400" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {post.learnerName}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        · {post.resultBadge} · {post.dateLabel}
                      </span>
                    </p>
                    <p className="text-xs text-slate-600 truncate">
                      {post.testCentre} · Shared on {post.sharedPlatforms.length}/{post.platforms.length}
                      {post.webhookSent ? ' · Webhook sent' : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveSharePostId(post.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1B43B8] bg-[#EEF2FC] hover:bg-[#dce5fa] rounded-md"
                  >
                    <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Share
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (activeSharePostId === post.id) setActiveSharePostId(null);
                      onDeletePost(post);
                    }}
                    aria-label={`Delete ${post.learnerName}'s post`}
                    className="p-1.5 text-slate-400 hover:text-rose-700 rounded-md"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Social Media Profile URLs & Optional Make / Zapier / Buffer Webhook */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
              <Link2 className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
              Social Media Profiles &amp; Auto-Post Webhook
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Paste your official page links to update the public social icons in your gallery and footer.
            </p>
          </div>
          {linksSavedNote && (
            <span className="text-xs font-medium text-emerald-700">Links saved</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {SOCIAL_PLATFORMS.map((platform) => (
            <div key={platform.id}>
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
                <SocialIcon platform={platform.id} className="w-3.5 h-3.5 text-slate-600" />
                {platform.label} URL
              </label>
              <input
                type="url"
                value={settings.socialLinks[platform.id]}
                onChange={(e) => updateSocialLink(platform.id, e.target.value, false)}
                onBlur={(e) => updateSocialLink(platform.id, e.target.value, true)}
                placeholder={platform.placeholderUrl}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
          ))}
        </div>

        <div className="pt-3 border-t border-slate-200 space-y-1.5">
          <label className="block text-xs font-semibold text-slate-800">
            Optional Auto-Post Webhook URL (Make.com, Zapier, Buffer, or Metricool — HTTPS)
          </label>
          <input
            type="url"
            value={settings.socialLinks.webhookUrl}
            onChange={(e) => updateSocialLink('webhookUrl', e.target.value, false)}
            onBlur={(e) => updateSocialLink('webhookUrl', e.target.value, true)}
            placeholder="https://hook.eu2.make.com/your-scenario-webhook"
            className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
          />
          <p className="text-[11px] text-slate-500 leading-relaxed">
            For security reasons, web browsers cannot log in and silently post videos straight into Facebook, Instagram, TikTok, YouTube, or Google on their own. Without a webhook, publishing copies your caption and opens your phone&apos;s native 1-tap share menu plus direct links to each app. If you paste an HTTPS Make.com / Zapier / Buffer webhook URL above, every new gallery post automatically notifies your workflow so your connected accounts can cross-post.
          </p>
        </div>
      </div>
    </div>
  );
}
