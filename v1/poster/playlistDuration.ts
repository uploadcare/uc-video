const EXTINF = /^#EXTINF:\s*([\d.]+)/;

const sumSegments = (playlist: string) =>
  playlist
    .split(/\r?\n/)
    .reduce((total, line) => total + Number(EXTINF.exec(line)?.[1] ?? 0), 0);

const firstVariantUri = (master: string) => {
  const lines = master.split(/\r?\n/).map((line) => line.trim());
  const index = lines.findIndex((line) => line.startsWith('#EXT-X-STREAM-INF'));
  if (index === -1) return null;
  return (
    lines.slice(index + 1).find((line) => line && !line.startsWith('#')) ?? null
  );
};

type FetchOptions = {
  signal?: AbortSignal;
  credentials?: RequestCredentials;
};

const fetchText = async (
  url: string,
  { signal, credentials }: FetchOptions,
) => {
  const response = await fetch(url, { signal, credentials });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return response.text();
};

/**
 * The duration in seconds of an HLS stream: the sum of the segment durations of
 * its first variant. Playlists on the Uploadcare CDN are cached as immutable, so
 * the player reuses these responses.
 */
export const fetchPlaylistDuration = async (
  url: string,
  options: FetchOptions = {},
): Promise<number> => {
  const playlist = await fetchText(url, options);
  if (playlist.includes('#EXTINF')) return sumSegments(playlist);

  const variant = firstVariantUri(playlist);
  if (!variant) throw new Error('No variant streams in the HLS playlist');

  const media = await fetchText(
    new URL(variant, new URL(url, location.href)).href,
    options,
  );
  return sumSegments(media);
};
