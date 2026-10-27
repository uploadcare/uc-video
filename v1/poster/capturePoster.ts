import { type CodecFamily, levelsToRemove } from '../codecs/codecs';
import type { CrossOrigin } from '../config';

const CAPTURE_TIMEOUT_MS = 15_000;

type CaptureOptions = {
  src: string;
  time: number;
  crossOrigin: CrossOrigin;
  codecFamily: CodecFamily;
  /** Rendered height of the player in device pixels, used to pick a rendition. */
  targetHeight: number;
  signal: AbortSignal;
};

const once = (target: EventTarget, type: string, signal: AbortSignal) => {
  const promise = new Promise<void>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    target.addEventListener(
      type,
      () => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      },
      { once: true },
    );
    signal.addEventListener('abort', onAbort, { once: true });
  });
  // Waiters left pending when capture finishes reject on cleanup; that's expected.
  promise.catch(() => {});
  return promise;
};

/**
 * Grabs a frame at `time` from a muted, detached `<video>` so the visible
 * player never seeks. Resolves with a JPEG blob.
 */
export const capturePoster = async ({
  src,
  time,
  crossOrigin,
  codecFamily,
  targetHeight,
  signal,
}: CaptureOptions): Promise<Blob> => {
  const { default: Hls } = await import('hls.js');
  signal.throwIfAborted();

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  if (crossOrigin) video.crossOrigin = crossOrigin;

  // AbortSignal.any() needs Safari 17.4 and Firefox 124, above the supported floor.
  const cleanup = new AbortController();
  const done = cleanup.signal;
  const abort = () => cleanup.abort();
  signal.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(abort, CAPTURE_TIMEOUT_MS);

  let hls: InstanceType<typeof Hls> | null = null;

  try {
    const loaded = once(video, 'loadeddata', done);

    if (Hls.isSupported()) {
      hls = new Hls({
        autoStartLoad: false,
        capLevelToPlayerSize: false,
        // One segment is all a frame needs.
        maxBufferLength: 1,
        maxMaxBufferLength: 1,
        maxBufferSize: 1,
        // Frames only: skips the alternate audio playlist and its segments.
        audioStreamController: undefined,
        xhrSetup:
          crossOrigin === 'use-credentials'
            ? (xhr) => {
                xhr.withCredentials = true;
              }
            : undefined,
      });
      const instance = hls;
      instance.on(Hls.Events.MANIFEST_PARSED, (_, { levels }) => {
        // Same codec as the player, so the frame comes from the renditions it plays.
        const skipped = new Set(levelsToRemove(levels, codecFamily));
        const candidates = levels
          .map((level, index) => ({ level, index }))
          .filter(({ index }) => !skipped.has(index));
        const match =
          candidates.find(({ level }) => level.height >= targetHeight) ??
          candidates.at(-1);
        instance.startLevel = match?.index ?? -1;
        instance.startLoad(time);
      });
      instance.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal) video.dispatchEvent(new Event('error'));
      });
      instance.loadSource(src);
      instance.attachMedia(video);
    } else {
      video.src = src;
      video.load();
    }

    await Promise.race([
      loaded,
      once(video, 'error', done).then(() => {
        throw new Error('Failed to load the video');
      }),
    ]);

    let target = time;
    if (Number.isFinite(video.duration) && target >= video.duration) {
      console.warn(
        `[uc-video] poster-offset (${time}s) exceeds the video duration (${video.duration}s). Using the last frame.`,
      );
      target = Math.max(0, video.duration - 0.1);
    }

    if (Math.abs(video.currentTime - target) > 0.25) {
      const seeked = once(video, 'seeked', done);
      video.currentTime = target;
      await seeked;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Failed to get a canvas context');
    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) =>
          blob
            ? resolve(blob)
            : reject(new Error('Failed to encode the frame')),
        'image/jpeg',
        0.85,
      ),
    );
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
    cleanup.abort();
    hls?.destroy();
    video.removeAttribute('src');
    video.load();
  }
};
