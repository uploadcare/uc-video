import { serializeOperations } from '@uploadcare/cdn-url';
import { format, resize } from '@uploadcare/cdn-url/ops';

const COVER_WIDTHS = [640, 960, 1280, 1920] as const;
const DEFAULT_COVER_WIDTH = 1280;

/**
 * A frame from Uploadcare's videoframe transformation, scaled and encoded as JPEG:
 * `{cdn}/{uuid}/videoframe/{t}s/-/resize/{w}x/-/format/jpeg/`.
 *
 * `@uploadcare/cdn-url` builds the image operations. It has no videoframe
 * helper (its conversions are `video`, `document` and `gif2video`), so the
 * `videoframe/{t}s/` segment is added here. The time is always sent in the
 * seconds format; a share of the duration is resolved on the client first.
 *
 * See https://uploadcare.com/docs/transformations/videoframe/
 */
export const createVideoFrameUrl = ({
  cdnBase,
  uuid,
  seconds,
  width = DEFAULT_COVER_WIDTH,
}: {
  cdnBase: string;
  uuid: string;
  seconds: number;
  width?: number;
}) => {
  const url = new URL(cdnBase);
  const time = Number(seconds.toFixed(1));
  const operations = serializeOperations([resize({ width }), format('jpeg')]);
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/${uuid}/videoframe/${time}s/${operations}`;
  return url.toString();
};

/**
 * The smallest standard width that covers the player at the device pixel ratio,
 * so covers share CDN cache entries. Falls back to 1280 before layout.
 */
export const pickCoverWidth = (cssWidth: number, dpr = 1) => {
  if (!cssWidth) return DEFAULT_COVER_WIDTH;
  const needed = cssWidth * dpr;
  return (
    COVER_WIDTHS.find((width) => width >= needed) ??
    COVER_WIDTHS[COVER_WIDTHS.length - 1]
  );
};
