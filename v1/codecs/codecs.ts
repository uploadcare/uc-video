export type Codec = 'auto' | 'h264' | 'h265';
export type CodecFamily = 'h264' | 'h265';

type LevelLike = {
  width: number;
  height: number;
  videoCodec?: string;
};

/** `avc1.64001f` → `h264`, `hvc1.1.6.L120.90` → `h265`; anything else is its fourcc. */
export const codecFamily = (videoCodec = '') => {
  const fourcc = videoCodec.split('.')[0]?.toLowerCase() ?? '';
  if (fourcc === 'avc1' || fourcc === 'avc3') return 'h264';
  if (fourcc === 'hvc1' || fourcc === 'hev1') return 'h265';
  return fourcc;
};

// A typical ABS 1080p H.265 rendition. Only hardware decoding counts: software HEVC
// drops frames and drains batteries, which is worse than the larger H.264 files.
const HEVC_PROBE: VideoConfiguration = {
  contentType: 'video/mp4; codecs="hvc1.1.6.L120.90"',
  width: 1920,
  height: 1080,
  bitrate: 3_000_000,
  framerate: 30,
};

let hevcProbe: Promise<boolean> | null = null;

export const decodesHevcEfficiently = () => {
  hevcProbe ??= (async () => {
    try {
      const info = await navigator.mediaCapabilities?.decodingInfo({
        type: 'media-source',
        video: HEVC_PROBE,
      });
      return Boolean(info?.supported && info.smooth && info.powerEfficient);
    } catch {
      return false;
    }
  })();
  return hevcProbe;
};

/** @internal Lets tests probe again with a stubbed `navigator.mediaCapabilities`. */
export const resetHevcProbe = () => {
  hevcProbe = null;
};

export const resolveCodecFamily = async (
  codec: Codec,
): Promise<CodecFamily> => {
  if (codec === 'h264' || codec === 'h265') return codec;
  return (await decodesHevcEfficiently()) ? 'h265' : 'h264';
};

/**
 * Indexes of the levels to drop so each resolution is offered once, in the
 * preferred codec. A resolution that only exists in another codec is kept, so
 * an H.265-only 4K rung stays available on devices that can play it.
 */
export const levelsToRemove = (
  levels: readonly LevelLike[],
  preferred: CodecFamily,
): number[] => {
  const bySize = new Map<number, number[]>();
  levels.forEach((level, index) => {
    const size = Math.min(
      level.width || level.height,
      level.height || level.width,
    );
    bySize.set(size, [...(bySize.get(size) ?? []), index]);
  });

  return [...bySize.values()].flatMap((indexes) => {
    const hasPreferred = indexes.some(
      (index) => codecFamily(levels[index].videoCodec) === preferred,
    );
    if (!hasPreferred) return [];
    return indexes.filter(
      (index) => codecFamily(levels[index].videoCodec) !== preferred,
    );
  });
};

type EngineLike = {
  levels: readonly LevelLike[];
  removeLevel(index: number): void;
};

export const filterEngineLevels = (
  engine: EngineLike,
  preferred: CodecFamily,
) => {
  const indexes = levelsToRemove(engine.levels, preferred);
  // Highest first, so the remaining indexes stay valid.
  for (const index of indexes.sort((a, b) => b - a)) {
    engine.removeLevel(index);
  }
  return indexes.length;
};
