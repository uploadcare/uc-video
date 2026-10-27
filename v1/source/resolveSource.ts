import { getPrefixedCdnBaseAsync } from '@uploadcare/cname-prefix/async';
import { DEFAULT_CDN_CNAME, PREFIXED_CDN_BASE } from '../config';

export type SourceInput = {
  src: string;
  uuid: string;
  cdnCname: string;
  pubKey: string;
};

export const createAdaptiveVideoUrl = (cdnBase: string, uuid: string) => {
  const url = new URL(cdnBase);
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/${uuid}/adaptive_video/`;
  return url.toString();
};

let warnedLegacyCdn = false;

/**
 * The manifest URL to play, in priority order: `src`, `cdn-cname` + `uuid`,
 * the `pub-key` subdomain + `uuid`, then legacy `ucarecdn.com` + `uuid`.
 */
export const resolveSource = async ({
  src,
  uuid,
  cdnCname,
  pubKey,
}: SourceInput): Promise<string> => {
  if (src) return src;
  if (!uuid) return '';

  if (cdnCname) return createAdaptiveVideoUrl(cdnCname, uuid);

  if (pubKey) {
    const cdnBase = await getPrefixedCdnBaseAsync(pubKey, PREFIXED_CDN_BASE);
    return createAdaptiveVideoUrl(cdnBase, uuid);
  }

  if (!warnedLegacyCdn) {
    warnedLegacyCdn = true;
    console.warn(
      '[uc-video] Neither `cdn-cname` nor `pub-key` is set, falling back to ucarecdn.com. ' +
        'Projects created after 2025-09-04 deliver from a personal *.ucarecd.net subdomain: set `pub-key` or `cdn-cname`.',
    );
  }
  return createAdaptiveVideoUrl(DEFAULT_CDN_CNAME, uuid);
};
