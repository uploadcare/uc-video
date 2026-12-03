import type { MediaTrack } from '../config';

export type UcTracksInput = {
  uuid: string;
  cdnBase: string;
  signal?: AbortSignal;
};

/**
 * Subtitles and storyboards Uploadcare generates for a file.
 *
 * The seam for automatic discovery: once the Uploadcare subtitles and storyboard
 * APIs ship, this resolves their URLs from `uuid` and `cdnBase`. Until then
 * it makes no requests and finds nothing; tracks come from `<track>` children
 * and the `tracks` property.
 */
export const resolveUcTracks = async (
  _input: UcTracksInput,
): Promise<MediaTrack[]> => [];
