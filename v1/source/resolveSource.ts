import {
  LEGACY_CDN_BASE,
  PREFIX_CDN_BASE,
  prefixedCdnBaseAsync,
} from '@uploadcare/cdn-url/cdn-base';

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
 * The CDN base for a file: `cdn-cname`, then the `pub-key` subdomain, then
 * legacy `ucarecdn.com` (with a one-time warning).
 */
export const resolveCdnBase = async ({
  cdnCname,
  pubKey,
}: Pick<SourceInput, 'cdnCname' | 'pubKey'>): Promise<string> => {
  if (cdnCname) return cdnCname;
  if (pubKey) return prefixedCdnBaseAsync(pubKey, PREFIX_CDN_BASE);

  if (!warnedLegacyCdn) {
    warnedLegacyCdn = true;
    console.warn(
      '[uc-video] Neither `cdn-cname` nor `pub-key` is set, falling back to ucarecdn.com. ' +
        'Projects created after 2025-09-04 deliver from a personal *.ucarecd.net subdomain: set `pub-key` or `cdn-cname`.',
    );
  }
  return LEGACY_CDN_BASE;
};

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

  return createAdaptiveVideoUrl(
    await resolveCdnBase({ cdnCname, pubKey }),
    uuid,
  );
};
