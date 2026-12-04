import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaTrack, UCVideo } from '../index';

const discovered = vi.hoisted(() => ({ tracks: [] as MediaTrack[] }));

vi.mock('../tracks/resolveUcTracks', () => ({
  resolveUcTracks: vi.fn(async () => discovered.tracks),
}));

import '../index';
import { resolveUcTracks } from '../tracks/resolveUcTracks';
import { absolutizeStoryboard } from '../tracks/storyboard';

const HLS = '/v1/test/fixtures/hls/master.m3u8';
const EN_VTT = '/v1/test/fixtures/subtitles/en.vtt';
const DE_SRT = '/v1/test/fixtures/subtitles/de.srt';
const STORYBOARD = '/v1/test/fixtures/storyboard/storyboard.vtt';

const mount = (attributes = '', children = '') => {
  document.body.innerHTML = `<uc-video style="width: 640px" src="${HLS}" cdn-cname="https://cdn.example.com" no-cover ${attributes}>${children}</uc-video>`;
  return document.querySelector('uc-video') as UCVideo;
};

const tracks = (el: UCVideo) =>
  Array.from(el.media?.querySelectorAll('track') ?? []);

const describeTracks = (el: UCVideo) =>
  tracks(el).map((track) => ({
    kind: track.kind,
    label: track.label,
    auto: track.hasAttribute('data-uc-auto'),
  }));

beforeEach(() => {
  discovered.tracks = [];
  vi.mocked(resolveUcTracks).mockClear();
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('storyboards', () => {
  it('adds a storyboard as a hidden metadata track', async () => {
    const el = mount(
      '',
      `<track kind="metadata" label="thumbnails" src="${STORYBOARD}" default>`,
    );

    await expect
      .poll(() => describeTracks(el))
      .toEqual([{ kind: 'metadata', label: 'thumbnails', auto: false }]);

    await expect
      .poll(
        () =>
          Array.from(el.media?.textTracks ?? []).find(
            (textTrack) => textTrack.kind === 'metadata',
          )?.mode,
      )
      .toBe('hidden');
  });

  it('feeds the time slider sprite URLs relative to the storyboard file', async () => {
    const el = mount(
      '',
      `<track kind="metadata" label="thumbnails" src="${STORYBOARD}" default>`,
    );

    type Store = { thumbnailsTrack?: { cues: { text: string }[] } | null };
    const cues = () =>
      (el.store as unknown as Store | null)?.thumbnailsTrack?.cues ?? [];

    await expect.poll(() => cues().length).toBe(3);
    expect(cues()[1].text).toBe(
      new URL(
        '/v1/test/fixtures/storyboard/sprite.jpg#xywh=160,0,160,90',
        location.href,
      ).href,
    );
  });

  it('passes other metadata tracks through by URL', async () => {
    const el = mount(
      '',
      `<track kind="metadata" label="chapter-data" src="${STORYBOARD}">`,
    );

    await expect
      .poll(() => tracks(el)[0]?.src)
      .toBe(new URL(STORYBOARD, location.href).href);
  });

  it('keeps the default subtitles showing next to a storyboard', async () => {
    const el = mount(
      '',
      `<track kind="metadata" label="thumbnails" src="${STORYBOARD}" default>
       <track kind="subtitles" srclang="en" label="English" src="${EN_VTT}" default>`,
    );

    await expect
      .poll(
        () =>
          Array.from(el.media?.textTracks ?? []).find(
            (textTrack) => textTrack.kind === 'subtitles',
          )?.mode,
      )
      .toBe('showing');
  });

  it('accepts storyboards through the tracks property', async () => {
    const el = mount();
    el.tracks = [{ kind: 'metadata', label: 'thumbnails', src: STORYBOARD }];

    await expect
      .poll(() => describeTracks(el))
      .toEqual([{ kind: 'metadata', label: 'thumbnails', auto: false }]);
  });
});

describe('auto-tracks', () => {
  it('adds the tracks Uploadcare has for the uuid, marked data-uc-auto', async () => {
    discovered.tracks = [
      { kind: 'subtitles', srclang: 'en', label: 'English', src: EN_VTT },
      { kind: 'metadata', label: 'thumbnails', src: STORYBOARD },
    ];
    const el = mount('uuid="abc"');

    await expect
      .poll(() => describeTracks(el))
      .toEqual([
        { kind: 'subtitles', label: 'English', auto: true },
        { kind: 'metadata', label: 'thumbnails', auto: true },
      ]);
    expect(resolveUcTracks).toHaveBeenCalledWith(
      expect.objectContaining({
        uuid: 'abc',
        cdnBase: 'https://cdn.example.com',
      }),
    );
  });

  it('never replaces tracks the page supplied', async () => {
    discovered.tracks = [
      {
        kind: 'subtitles',
        srclang: 'de',
        label: 'Deutsch (auto)',
        src: EN_VTT,
      },
      {
        kind: 'subtitles',
        srclang: 'en',
        label: 'English (auto)',
        src: EN_VTT,
      },
    ];
    const el = mount(
      'uuid="abc"',
      `<track kind="subtitles" srclang="de" label="Deutsch" src="${DE_SRT}">`,
    );

    await expect
      .poll(() => describeTracks(el))
      .toEqual([
        { kind: 'subtitles', label: 'Deutsch', auto: false },
        { kind: 'subtitles', label: 'English (auto)', auto: true },
      ]);
  });

  it('adds nothing with auto-tracks="none"', async () => {
    discovered.tracks = [
      { kind: 'subtitles', srclang: 'en', label: 'English', src: EN_VTT },
    ];
    const el = mount('uuid="abc" auto-tracks="none"');

    await expect.poll(() => el.media?.getAttribute('src')).toBe(HLS);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(tracks(el)).toEqual([]);
    expect(resolveUcTracks).not.toHaveBeenCalled();

    el.autoTracks = 'auto';
    await expect
      .poll(() => describeTracks(el))
      .toEqual([{ kind: 'subtitles', label: 'English', auto: true }]);

    el.autoTracks = 'none';
    await expect.poll(() => tracks(el)).toEqual([]);
  });

  it('does not look up tracks without a uuid', async () => {
    const el = mount();
    await expect.poll(() => el.media?.getAttribute('src')).toBe(HLS);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(resolveUcTracks).not.toHaveBeenCalled();
  });
});

describe('absolutizeStoryboard', () => {
  it('resolves cue payloads and leaves headers, timings and absolute URLs alone', () => {
    const vtt = [
      'WEBVTT',
      '',
      'NOTE sprite.jpg is relative',
      '',
      '1',
      '00:00:00.000 --> 00:00:02.000',
      'sprite.jpg#xywh=0,0,160,90',
      '',
      '00:00:02.000 --> 00:00:04.000',
      'https://img.example.com/b.jpg#xywh=160,0,160,90',
    ].join('\n');

    expect(
      absolutizeStoryboard(vtt, 'https://cdn.example.com/abc/storyboard.vtt'),
    ).toBe(
      [
        'WEBVTT',
        '',
        'NOTE sprite.jpg is relative',
        '',
        '1',
        '00:00:00.000 --> 00:00:02.000',
        'https://cdn.example.com/abc/sprite.jpg#xywh=0,0,160,90',
        '',
        '00:00:02.000 --> 00:00:04.000',
        'https://img.example.com/b.jpg#xywh=160,0,160,90',
      ].join('\n'),
    );
  });
});
