import { useCallback, useRef } from "react";

/** Every Nibblearn audio and video element that is mounted on the page. */
const players = new Set<HTMLMediaElement>();

/**
 * One player at a time: starting a Nibblearn audio or video pauses the others on the page.
 * Pass `attach` as the media element's `ref` and call `onPlay` from its `play` event. The element is
 * also paused when it unmounts, so sound never outlives the step it belongs to.
 */
export function useExclusiveMedia() {
  const current = useRef<HTMLMediaElement | null>(null);
  const attach = useCallback((el: HTMLMediaElement | null) => {
    const previous = current.current;
    if (previous && previous !== el) {
      players.delete(previous);
      previous.pause();
    }
    current.current = el;
    if (el) players.add(el);
  }, []);
  const onPlay = useCallback((el: HTMLMediaElement) => {
    for (const other of players) if (other !== el && !other.paused) other.pause();
  }, []);
  return { attach, onPlay };
}
