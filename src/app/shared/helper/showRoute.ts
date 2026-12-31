const SHOW_SLUG_URL_PATTERN = /^\/shows\/s\/([^/?#]+)(?:[?#]|$)/;

export function parseShowSlugFromUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const match = SHOW_SLUG_URL_PATTERN.exec(url);
  return match ? decodeURIComponent(match[1]) : undefined;
}
