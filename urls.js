// Link helpers.

// Pulls the 11-character video id out of youtu.be / youtube.com watch, embed, shorts and live links. '' if not YouTube.
export function youtubeId(url) {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    let id = '';
    if (host === 'youtu.be') id = parsed.pathname.split('/').filter(Boolean)[0] || '';
    else if (['youtube.com', 'm.youtube.com', 'youtube-nocookie.com'].includes(host)) {
      id = parsed.searchParams.get('v') || parsed.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1] || '';
    }
    return /^[\w-]{11}$/.test(id) ? id : '';
  } catch { return ''; }
}

// Only lets http(s) URLs through, so a bad `link` in the data can never become a javascript: href.
export function safeExternalUrl(url) {
  try { const parsed = new URL(url); return ['https:', 'http:'].includes(parsed.protocol) ? parsed.href : ''; }
  catch { return ''; }
}

// In the SRDL data every record stores its video under `link`; anything that isn't an http(s) URL comes back as ''.
export function recordVideoUrl(record) {
  return safeExternalUrl(record?.link ?? '');
}
