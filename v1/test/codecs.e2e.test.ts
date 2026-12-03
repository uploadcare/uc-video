import { Hls } from '@videojs/hlsjs-video';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  codecFamily,
  filterEngineLevels,
  levelsToRemove,
  resetHevcProbe,
  resolveCodecFamily,
} from '../codecs/codecs';
import type { UCVideo } from '../index';
import '../index';

const BOTH = '/v1/test/fixtures/hls/both-codecs.m3u8';

const level = (height: number, videoCodec: string) => ({
  width: Math.round((height * 16) / 9),
  height,
  videoCodec,
});

const AVC = 'avc1.64001f';
const HEVC = 'hvc1.1.6.L120.90';

// Playwright's Chromium decodes neither H.264 nor H.265; pretend it does so hls.js keeps both ladders.
const pretendBothCodecsPlay = () => {
  const original = MediaSource.isTypeSupported.bind(MediaSource);
  return vi
    .spyOn(MediaSource, 'isTypeSupported')
    .mockImplementation(
      (type) => /avc1|hvc1|mp4a/.test(type) || original(type),
    );
};

const stubHevcDecoding = (powerEfficient: boolean) => {
  resetHevcProbe();
  return vi
    .spyOn(navigator.mediaCapabilities, 'decodingInfo')
    .mockResolvedValue({
      supported: true,
      smooth: true,
      powerEfficient,
    } as MediaCapabilitiesDecodingInfo);
};

afterEach(() => {
  vi.restoreAllMocks();
  resetHevcProbe();
  document.body.innerHTML = '';
});

describe('codecFamily', () => {
  it.each([
    ['avc1.64001f', 'h264'],
    ['avc3.640028', 'h264'],
    ['hvc1.1.6.L120.90', 'h265'],
    ['hev1.1.6.L120.90', 'h265'],
    ['vp09.00.31.08', 'vp09'],
    ['', ''],
  ])('%s → %s', (codec, family) => {
    expect(codecFamily(codec)).toBe(family);
  });
});

describe('levelsToRemove', () => {
  const both = [
    level(360, AVC),
    level(360, HEVC),
    level(1080, AVC),
    level(1080, HEVC),
  ];

  it('keeps one codec per resolution', () => {
    expect(levelsToRemove(both, 'h265')).toEqual([0, 2]);
    expect(levelsToRemove(both, 'h264')).toEqual([1, 3]);
  });

  it('keeps rungs that only exist in the other codec', () => {
    const mixed = [level(1080, AVC), level(1080, HEVC), level(2160, HEVC)];
    expect(levelsToRemove(mixed, 'h264')).toEqual([1]);
  });

  it('leaves a single-codec ladder alone', () => {
    expect(levelsToRemove([level(360, AVC), level(720, AVC)], 'h265')).toEqual(
      [],
    );
  });

  it('groups portrait renditions by their short side', () => {
    const portrait = [
      { width: 1080, height: 1920, videoCodec: AVC },
      { width: 1080, height: 1920, videoCodec: HEVC },
    ];
    expect(levelsToRemove(portrait, 'h265')).toEqual([0]);
  });
});

describe('resolveCodecFamily', () => {
  it('honors an explicit codec', async () => {
    await expect(resolveCodecFamily('h264')).resolves.toBe('h264');
    await expect(resolveCodecFamily('h265')).resolves.toBe('h265');
  });

  it('prefers H.265 only when it decodes power-efficiently', async () => {
    stubHevcDecoding(true);
    await expect(resolveCodecFamily('auto')).resolves.toBe('h265');

    stubHevcDecoding(false);
    await expect(resolveCodecFamily('auto')).resolves.toBe('h264');
  });

  it('falls back to H.264 when the probe fails', async () => {
    resetHevcProbe();
    vi.spyOn(navigator.mediaCapabilities, 'decodingInfo').mockRejectedValue(
      new TypeError(),
    );
    await expect(resolveCodecFamily('auto')).resolves.toBe('h264');
  });
});

describe('filterEngineLevels with hls.js', () => {
  it('drops the other codec when the manifest is parsed', async () => {
    pretendBothCodecsPlay();
    const hls = new Hls({ autoStartLoad: false });

    const parsed = new Promise<number[]>((resolve) => {
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        filterEngineLevels(hls, 'h264');
        resolve(hls.levels.map((l) => l.height));
      });
    });
    hls.loadSource(BOTH);
    hls.attachMedia(document.createElement('video'));

    expect(await parsed).toEqual([360, 720, 2160]);
    expect(hls.levels.map((l) => codecFamily(l.videoCodec))).toEqual([
      'h264',
      'h264',
      'h265',
    ]);
    hls.destroy();
  });
});

describe('uc-video codec selection', () => {
  const mount = (attributes: string) => {
    document.body.innerHTML = `<uc-video style="width: 640px" src="${BOTH}" preload="metadata" ${attributes}></uc-video>`;
    return document.querySelector('uc-video') as UCVideo;
  };

  type Level = { height: number; videoCodec?: string };
  type Rendition = { height?: number; codec?: string };
  type Engine = {
    levels: Level[];
    on(event: string, listener: () => void): void;
  };
  type Media = HTMLElement & {
    engine: Engine | null;
    videoRenditions?: Iterable<Rendition>;
  };

  // The fixture's segments are VP9, which can't decode as H.264/H.265, so hls.js starts
  // dropping levels once segments load. Read the ladder the moment the manifest is parsed.
  const ladderOnParse = (el: UCVideo) =>
    new Promise<{ levels: string[]; menu: string[] }>((resolve) => {
      el.media?.addEventListener('loadstart', () => {
        const media = el.media as unknown as Media;
        media.engine?.on('hlsManifestParsed', () => {
          resolve({
            levels:
              media.engine?.levels.map(
                (l) => `${l.height}:${codecFamily(l.videoCodec)}`,
              ) ?? [],
            menu: Array.from(
              media.videoRenditions ?? [],
              (r) => `${r.height}:${codecFamily(r.codec)}`,
            ),
          });
        });
      });
    });

  const H265_LADDER = ['360:h265', '720:h265', '2160:h265'];
  const H264_LADDER = ['360:h264', '720:h264', '2160:h265'];

  it('shows each resolution once, in H.265 when forced', async () => {
    pretendBothCodecsPlay();
    const el = mount('codec="h265"');

    expect(await ladderOnParse(el)).toEqual({
      levels: H265_LADDER,
      menu: H265_LADDER,
    });
  });

  it('keeps the H.265-only 4K rung when H.264 is preferred', async () => {
    pretendBothCodecsPlay();
    const el = mount('codec="h264"');

    expect(await ladderOnParse(el)).toEqual({
      levels: H264_LADDER,
      menu: H264_LADDER,
    });
  });

  it('picks H.265 automatically on hardware that decodes it efficiently', async () => {
    pretendBothCodecsPlay();
    stubHevcDecoding(true);
    const el = mount('');

    expect((await ladderOnParse(el)).levels).toEqual(H265_LADDER);
  });

  it('picks H.264 automatically when H.265 would decode in software', async () => {
    pretendBothCodecsPlay();
    stubHevcDecoding(false);
    const el = mount('');

    expect((await ladderOnParse(el)).levels).toEqual(H264_LADDER);
  });

  it('reloads with the other ladder when codec changes', async () => {
    pretendBothCodecsPlay();
    const el = mount('codec="h265"');
    expect((await ladderOnParse(el)).levels).toEqual(H265_LADDER);

    const reloaded = ladderOnParse(el);
    el.codec = 'h264';
    expect((await reloaded).levels).toEqual(H264_LADDER);
  });
});
