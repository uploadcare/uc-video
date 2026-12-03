import { type ConversionKind, serializeFileUrl } from '@uploadcare/cdn-url';
import { resize } from '@uploadcare/cdn-url/ops';

const COVER_WIDTHS = [640, 960, 1280, 1920] as const;
const DEFAULT_COVER_WIDTH = 1280;

/**
 * A frame from Uploadcare's videoframe transformation, scaled to the player:
 * `{cdn}/{uuid}/videoframe/{t}s/-/resize/{w}x/`. The CDN serves it as JPEG.
 *
 * Built with `@uploadcare/cdn-url`. It has no videoframe helper yet (its
 * conversions are `video`, `document` and `gif2video`), but `serializeFileUrl`
 * puts the conversion segment between the uuid and the operations, which is
 * exactly where `videoframe/{t}s` goes. The time is always sent in the seconds
 * format; a share of the duration is resolved on the client first.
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
}) =>
  serializeFileUrl({
    cdnBase,
    uuid,
    conversion: `videoframe/${Number(seconds.toFixed(1))}s` as ConversionKind,
    operations: [resize({ width })],
  });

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
