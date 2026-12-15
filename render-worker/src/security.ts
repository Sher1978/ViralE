const DEFAULT_ALLOWED_HOSTS = [
  'pexels.com',
  'images.pexels.com',
  'videos.pexels.com',
  'supabase.co',
  'r2.dev',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'cdn.jsdelivr.net',
  'fal.media',
  'v3.fal.media',
];

export function getAllowedHosts(): string[] {
  const envHosts = (process.env.ALLOWED_MEDIA_HOSTS || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return Array.from(new Set([...DEFAULT_ALLOWED_HOSTS, ...envHosts]));
}

export function assertSafeMediaUrl(rawUrl: string): void {
  if (!rawUrl) return;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid media URL: ${rawUrl}`);
  }

  if (parsed.protocol !== 'https:') {
    throw new Error(`Blocked non-HTTPS media URL: ${rawUrl}`);
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    throw new Error(`Blocked internal/private host: ${host}`);
  }

  const allowed = getAllowedHosts();
  const ok = allowed.some((a) => host === a || host.endsWith(`.${a}`));
  if (!ok) {
    throw new Error(`Blocked untrusted media host: ${host}`);
  }
}

export function validateTimelineUrls(timeline: any): void {
  if (!timeline) return;
  if (timeline.audio?.masterAudioUrl) assertSafeMediaUrl(timeline.audio.masterAudioUrl);
  if (timeline.audio?.masterVideoUrl) assertSafeMediaUrl(timeline.audio.masterVideoUrl);
  if (timeline.audio?.musicUrl) assertSafeMediaUrl(timeline.audio.musicUrl);
  for (const b of timeline.bRollTrack || []) {
    if (b?.url) assertSafeMediaUrl(b.url);
  }
}
