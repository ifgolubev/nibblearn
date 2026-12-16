import { useRef, useState, type CSSProperties } from "react";
import clsx from "clsx";
import { VolumeX } from "lucide-react";
import type { Audio } from "@nibblearn/core";
import { useTranslator } from "../context/NibblearnProvider";
import { useExclusiveMedia } from "../hooks/useExclusiveMedia";
import { useResolvedSrc } from "../hooks/useResolvedSrc";
import { RichText } from "./RichText";

export interface SafeAudioProps {
  audio: Audio;
  className?: string;
  style?: CSSProperties;
  /** Called the first time playback starts. */
  onPlay?: () => void;
}

/**
 * Self-hosted audio clip with the browser's native controls (position and length included),
 * an optional caption and transcript, and a fallback when the file is missing or blocked.
 * Never autoplays. `src` goes through the provider's `resolveAsset` (see `useResolvedSrc`):
 * when the file fails to load (an expired signed link), a fresh URL is requested once and
 * playback continues from the same position.
 */
export function SafeAudio({ audio, className, style, onPlay }: SafeAudioProps) {
  const t = useTranslator();
  const resolved = useResolvedSrc(audio.src, "audio");
  const { attach, onPlay: pauseOthers } = useExclusiveMedia();
  const [failed, setFailed] = useState(false);
  const [played, setPlayed] = useState(false);
  const [prevSrc, setPrevSrc] = useState(audio.src);
  // Where to continue after the URL was refreshed: position, and whether it was playing.
  const resume = useRef<{ time: number; playing: boolean } | null>(null);
  // True between a press on play and the first pause, also while the file is still loading.
  const wantsPlay = useRef(false);
  if (prevSrc !== audio.src) {
    setPrevSrc(audio.src);
    setFailed(false);
    setPlayed(false);
  }
  const name = audio.title || t("common.audio");
  return (
    <div className={clsx("nb-audio", className)} style={style}>
      {audio.title && <div className="nb-audio__title">{audio.title}</div>}
      {resolved.status === "loading" ? (
        <div className="nb-audio__loading" role="img" aria-busy="true" aria-label={name} />
      ) : failed || resolved.status === "error" || !resolved.src ? (
        <div className="nb-audio__fallback" role="img" aria-label={t("common.audioUnavailable")}>
          <VolumeX aria-hidden size={18} />
          <span>{t("common.audioUnavailable")}</span>
        </div>
      ) : (
        <audio
          ref={attach}
          src={resolved.src}
          controls
          preload="metadata"
          aria-label={name}
          onError={(e) => {
            const el = e.currentTarget;
            resume.current = { time: el.currentTime || 0, playing: wantsPlay.current };
            if (!resolved.retry()) {
              resume.current = null;
              setFailed(true);
            }
          }}
          onLoadedMetadata={(e) => {
            const at = resume.current;
            if (!at) return;
            resume.current = null;
            const el = e.currentTarget;
            if (at.time > 0) el.currentTime = at.time;
            // The learner already pressed play on this clip, so this is not autoplay.
            if (at.playing) void Promise.resolve(el.play()).catch(() => {});
          }}
          onPlay={(e) => {
            wantsPlay.current = true;
            pauseOthers(e.currentTarget);
            if (played) return;
            setPlayed(true);
            onPlay?.();
          }}
          onPause={(e) => {
            // A pause caused by a load error is not the learner's choice.
            if (!e.currentTarget.error) wantsPlay.current = false;
          }}
        />
      )}
      {audio.caption && <div className="nb-audio__caption">{audio.caption}</div>}
      {audio.transcript && (
        <details className="nb-audio__transcript">
          <summary>{t("common.transcript")}</summary>
          <RichText text={audio.transcript} paragraphs />
        </details>
      )}
    </div>
  );
}
