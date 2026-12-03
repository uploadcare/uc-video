const COVER_WIDTHS = [640, 960, 1280, 1920] as const;
const DEFAULT_COVER_WIDTH = 1280;

/**
 * A frame from Uploadcare's videoframe transformation, scaled and encoded as JPEG:
 * `{cdn}/{uuid}/videoframe/{t}s/-/resize/{w}x/-/format/jpeg/`.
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
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/${uuid}/videoframe/${time}s/-/resize/${width}x/-/format/jpeg/`;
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
