const TIMING = /-->/;

/** A storyboard: a metadata track the time slider reads previews from. */
export const isStoryboard = (track: { kind?: string; label?: string }) =>
  track.kind === 'metadata' && track.label === 'thumbnails';

/**
 * Makes the image URLs in a storyboard's cues absolute, relative to the file
 * they came from.
 *
 * Video.js resolves them against the `<track>` it finds for the text track, and
 * with `<hlsjs-video>` it finds none (the track it reads belongs to the inner
 * `<video>`), so relative sprites would resolve against the page.
 */
export const absolutizeStoryboard = (vtt: string, base: string) => {
  const lines = vtt.split(/\r?\n/);
  let inCue = false;

  return lines
    .map((line) => {
      if (!line.trim()) {
        inCue = false;
        return line;
      }
      if (TIMING.test(line)) {
        inCue = true;
        return line;
      }
      if (!inCue) return line;

      try {
        return new URL(line.trim(), base).href;
      } catch {
        return line;
      }
    })
    .join('\n');
};
