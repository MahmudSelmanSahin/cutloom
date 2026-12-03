import { clipEnd } from "../../shared/schema.ts";

export interface ClipSpan {
  at: number;
  in: number;
  out: number;
}

/** The parts of an HTMLVideoElement the playback clock reads. */
export interface VideoClock {
  currentTime: number;
  paused: boolean;
  seeking: boolean;
  readyState: number;
}

/** HTMLMediaElement.HAVE_FUTURE_DATA */
const CAN_PLAY = 3;

/**
 * Next playhead time while playing.
 *
 * When the active video clip is playing, the video element is the master
 * clock: the playhead follows the picture, and a video that is buffering or
 * seeking holds the playhead instead of being seeked again and again. With no
 * video playing (a gap, or audio only) the wall clock drives the playhead.
 */
export function nextTime(prev: number, dt: number, clip: ClipSpan | undefined, video: VideoClock | undefined): number {
  if (!clip || !video || video.paused) return prev + dt;
  if (video.seeking || video.readyState < CAN_PLAY) return prev;
  const t = clip.at + (video.currentTime - clip.in);
  // The element has not reached this clip yet (a seek is about to start).
  if (t < clip.at - 0.1 || t > clipEnd(clip) + 0.5) return prev + dt;
  return t;
}
