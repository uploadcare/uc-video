import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UCVideo } from '../index';
import '../index';
import { createVideoFrameUrl, pickCoverWidth } from '../poster/coverUrl';
import { fetchPlaylistDuration } from '../poster/playlistDuration';
import {
  parsePosterOffset,
  resolveOffsetSeconds,
} from '../poster/posterOffset';

const HLS = '/v1/test/fixtures/hls/master.m3u8';
const CDN = 'https://cdn.example.com';
// The fixture stream is three 2 s segments.
const FIXTURE_DURATION = 6;

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('parsePosterOffset', () => {
  it.each([
    ['1:30', 90],
    ['01:30', 90],
    ['1:02:03', 3723],
    ['00:01:23.500', 83.5],
    ['0:05', 5],
    ['90', 90],
    ['90s', 90],
    ['3.5', 3.5],
    ['3.5s', 3.5],
    [12, 12],
  ])('reads %s as %s seconds', (input, seconds) => {
    expect(parsePosterOffset(input)).toEqual({ kind: 'absolute', seconds });
  });

  it.each([
    ['50%', 0.5],
    ['12.5%', 0.125],
    ['0%', 0],
    ['100%', 1],
  ])('reads %s as a share of the duration', (input, ratio) => {
    expect(parsePosterOffset(input)).toEqual({ kind: 'relative', ratio });
  });

  it.each([[''], ['  '], [null], [undefined]])(
    'treats %j as unset',
    (input) => {
      expect(parsePosterOffset(input)).toBeNull();
    },
  );

  it.each([['abc'], ['-5'], ['150%'], ['1:60'], ['1:2:3:4'], ['5m'], [-1]])(
    'rejects %j',
    (input) => {
      expect(parsePosterOffset(input)).toBe('invalid');
    },
  );
});

describe('resolveOffsetSeconds', () => {
  it('resolves a share of the duration, rounded to 0.1 s', () => {
    expect(resolveOffsetSeconds({ kind: 'relative', ratio: 0.5 }, 61.27)).toBe(
      30.6,
    );
  });

  it('keeps the frame a margin before the end', () => {
    expect(resolveOffsetSeconds({ kind: 'relative', ratio: 1 }, 120)).toBe(
      118.5,
    );
    expect(resolveOffsetSeconds({ kind: 'absolute', seconds: 200 }, 120)).toBe(
      118.5,
    );
    // A real Uploadcare stream: listed at 283.0 s, frames exist up to 281.9 s.
    expect(resolveOffsetSeconds({ kind: 'relative', ratio: 1 }, 283)).toBe(
      281.5,
    );
  });

  it('never goes below zero on very short videos', () => {
    expect(resolveOffsetSeconds({ kind: 'absolute', seconds: 5 }, 1)).toBe(0);
  });

  it('needs a duration for a share', () => {
    expect(resolveOffsetSeconds({ kind: 'relative', ratio: 0.5 })).toBe(
      undefined,
    );
  });

  it('rounds an absolute time without a duration', () => {
    expect(resolveOffsetSeconds({ kind: 'absolute', seconds: 3.14159 })).toBe(
      3.1,
    );
  });
});

describe('createVideoFrameUrl', () => {
  it('builds a videoframe URL with resize and JPEG', () => {
    expect(
      createVideoFrameUrl({ cdnBase: `${CDN}/`, uuid: 'abc', seconds: 2.5 }),
    ).toBe(`${CDN}/abc/videoframe/2.5s/-/resize/1280x/-/format/jpeg/`);
  });

  it('keeps a path prefix on the CDN base', () => {
    expect(
      createVideoFrameUrl({
        cdnBase: `${CDN}/prefix`,
        uuid: 'abc',
        seconds: 0,
        width: 640,
      }),
    ).toBe(`${CDN}/prefix/abc/videoframe/0s/-/resize/640x/-/format/jpeg/`);
  });
});

describe('pickCoverWidth', () => {
  it.each([
    [0, 1, 1280],
    [320, 1, 640],
    [640, 2, 1280],
    [700, 1, 960],
    [1600, 2, 1920],
  ])('picks a width for %s px at %sx', (width, dpr, expected) => {
    expect(pickCoverWidth(width, dpr)).toBe(expected);
  });
});

describe('fetchPlaylistDuration', () => {
  it('sums the segments of the first variant of a master playlist', async () => {
    await expect(fetchPlaylistDuration(HLS)).resolves.toBe(FIXTURE_DURATION);
  });

  it('sums a media playlist directly', async () => {
    await expect(
      fetchPlaylistDuration('/v1/test/fixtures/hls/0/index.m3u8'),
    ).resolves.toBe(FIXTURE_DURATION);
  });
});

describe('uc-video cover', () => {
  const mount = (attributes = '') => {
    document.body.innerHTML = `<uc-video style="width: 320px" src="${HLS}" cdn-cname="${CDN}" ${attributes}></uc-video>`;
    return document.querySelector('uc-video') as UCVideo;
  };

  const poster = (el: UCVideo) =>
    el.shadowRoot?.querySelector('video-player')?.getAttribute('poster');

  const frame = (seconds: string) =>
    new RegExp(
      `^${CDN}/abc/videoframe/${seconds.replace('.', '\\.')}s/-/resize/\\d+x/-/format/jpeg/$`,
    );

  it('shows the first frame by default', async () => {
    const el = mount('uuid="abc"');
    await expect.poll(() => poster(el)).toMatch(frame('0'));
  });

  it('shows the frame at poster-offset', async () => {
    const el = mount('uuid="abc" poster-offset="0:02"');
    await expect.poll(() => poster(el)).toMatch(frame('2'));
  });

  it('accepts the 0.x posterOffset spelling', async () => {
    const el = mount('uuid="abc" posterOffset="3s"');
    await expect.poll(() => poster(el)).toMatch(frame('3'));
  });

  it('resolves a percent offset against the playlist duration', async () => {
    const el = mount('uuid="abc" poster-offset="50%"');
    await expect.poll(() => poster(el)).toMatch(frame('3'));
  });

  it('clamps an offset past the end to the last frame', async () => {
    const el = mount('uuid="abc" poster-offset="1:00"');
    await expect.poll(() => poster(el)).toMatch(frame('4.5'));
  });

  it('falls back to the first frame on an invalid offset', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount('uuid="abc" poster-offset="soon"');
    await expect.poll(() => poster(el)).toMatch(frame('0'));
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Invalid poster-offset "soon"'),
    );
  });

  it('follows poster-offset changes', async () => {
    const el = mount('uuid="abc"');
    await expect.poll(() => poster(el)).toMatch(frame('0'));
    el.posterOffset = '4';
    await expect.poll(() => poster(el)).toMatch(frame('4'));
  });

  it('shows no cover with no-cover', async () => {
    const el = mount('uuid="abc" no-cover');
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(poster(el)).toBeNull();

    el.noCover = false;
    await expect.poll(() => poster(el)).toMatch(frame('0'));
  });

  it('shows no cover without a uuid', async () => {
    const el = mount();
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(poster(el)).toBeNull();
  });

  it('sets the cover with preload="none" without loading the stream', async () => {
    const el = mount('uuid="abc" preload="none"');
    await expect.poll(() => poster(el)).toMatch(frame('0'));
    expect(el.media?.readyState ?? 0).toBe(0);
  });
});
