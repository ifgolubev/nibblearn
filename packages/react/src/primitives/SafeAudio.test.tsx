import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Audio } from "@nibblearn/core";
import { NibblearnProvider, type AssetResolver } from "../context/NibblearnProvider";
import { SafeAudio } from "./SafeAudio";
import { SafeVideo } from "./SafeVideo";

const show = (audio: Audio, resolveAsset?: AssetResolver, onPlay?: () => void) =>
  render(
    <NibblearnProvider resolveAsset={resolveAsset}>
      <SafeAudio audio={audio} onPlay={onPlay} />
    </NibblearnProvider>,
  );

const audioEl = () => document.querySelector("audio");
/** jsdom has no playback: mark an element as playing and record pauses. */
const markPlaying = (el: HTMLMediaElement) => {
  Object.defineProperty(el, "paused", { configurable: true, value: false });
  const pause = vi.fn(() =>
    Object.defineProperty(el, "paused", { configurable: true, value: true }),
  );
  el.pause = pause;
  return pause;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SafeAudio", () => {
  it("renders a native player with controls, a name and no autoplay", () => {
    show({ src: "/media/call.mp3", title: "Client call", caption: "Recorded with permission" });
    const el = audioEl()!;
    expect(el).toHaveAttribute("src", "/media/call.mp3");
    expect(el).toHaveAttribute("controls");
    expect(el).toHaveAttribute("preload", "metadata");
    expect(el).not.toHaveAttribute("autoplay");
    expect(screen.getByLabelText("Client call")).toBe(el);
    expect(screen.getByText("Recorded with permission")).toBeInTheDocument();
  });

  it("falls back to a generic name and offers the transcript", () => {
    show({ src: "/media/call.mp3", transcript: "First line.\n\nSecond line." });
    expect(screen.getByLabelText("Audio")).toBe(audioEl());
    const details = document.querySelector("details")!;
    expect(details.querySelector("summary")).toHaveTextContent("Transcript");
    expect(details).toHaveTextContent("First line.");
    expect(details.querySelectorAll("p")).toHaveLength(2);
  });

  it("fails closed for asset: references without a resolver, with no request", () => {
    show({ src: "asset:uploads/call.mp3" });
    expect(audioEl()).toBeNull();
    expect(screen.getByText("Audio unavailable")).toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain("asset:uploads");
  });

  it("gets the URL from the host's resolver, which is told the file is audio", async () => {
    const resolver = vi.fn<AssetResolver>((key) => `https://signed.example/${key.slice(6)}?sig=1`);
    show({ src: "asset:call.mp3" }, resolver);
    await waitFor(() =>
      expect(audioEl()?.getAttribute("src")).toBe("https://signed.example/call.mp3?sig=1"),
    );
    expect(resolver).toHaveBeenCalledWith("asset:call.mp3", { reason: "initial", kind: "audio" });
  });

  it("asks for a fresh URL once when the link expired and continues from the same position", async () => {
    let n = 0;
    const resolver = vi.fn<AssetResolver>(() => `https://signed.example/call.mp3?sig=${++n}`);
    const play = vi
      .spyOn(HTMLMediaElement.prototype, "play")
      .mockImplementation(() => Promise.resolve());
    show({ src: "asset:call.mp3" }, resolver);
    await waitFor(() => expect(audioEl()?.getAttribute("src")).toContain("sig=1"));

    const first = audioEl()!;
    fireEvent.play(first); // the learner pressed play
    first.currentTime = 42;
    fireEvent.error(first); // the signed link has expired
    await waitFor(() => expect(audioEl()?.getAttribute("src")).toContain("sig=2"));
    expect(resolver).toHaveBeenLastCalledWith("asset:call.mp3", { reason: "retry", kind: "audio" });

    const second = audioEl()!;
    fireEvent.loadedMetadata(second);
    expect(second.currentTime).toBe(42);
    expect(play).toHaveBeenCalledTimes(1);

    // A second failure shows the fallback instead of asking again.
    fireEvent.error(second);
    expect(audioEl()).toBeNull();
    expect(screen.getByText("Audio unavailable")).toBeInTheDocument();
    expect(resolver).toHaveBeenCalledTimes(2);
  });

  it("does not start playing after a refresh when the learner had not pressed play", async () => {
    let n = 0;
    const resolver = vi.fn<AssetResolver>(() => `https://signed.example/call.mp3?sig=${++n}`);
    const play = vi
      .spyOn(HTMLMediaElement.prototype, "play")
      .mockImplementation(() => Promise.resolve());
    show({ src: "asset:call.mp3" }, resolver);
    await waitFor(() => expect(audioEl()).not.toBeNull());
    fireEvent.error(audioEl()!);
    await waitFor(() => expect(audioEl()?.getAttribute("src")).toContain("sig=2"));
    fireEvent.loadedMetadata(audioEl()!);
    expect(play).not.toHaveBeenCalled();
  });

  it("shows a fallback when an ordinary file fails to load", () => {
    show({ src: "/media/missing.mp3" });
    fireEvent.error(audioEl()!);
    expect(audioEl()).toBeNull();
    expect(screen.getByText("Audio unavailable")).toBeInTheDocument();
  });

  it("reports the first play only", () => {
    const onPlay = vi.fn();
    show({ src: "/media/call.mp3" }, undefined, onPlay);
    fireEvent.play(audioEl()!);
    fireEvent.play(audioEl()!);
    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it("pauses other audio and video when one starts, and stops when it unmounts", async () => {
    const view = render(
      <NibblearnProvider>
        <SafeAudio audio={{ src: "/a.mp3", title: "A" }} />
        <SafeAudio audio={{ src: "/b.mp3", title: "B" }} />
        <SafeVideo video={{ src: "/c.mp4", title: "C" }} />
      </NibblearnProvider>,
    );
    const a = screen.getByLabelText<HTMLAudioElement>("A");
    const b = screen.getByLabelText<HTMLAudioElement>("B");
    const c = screen.getByLabelText<HTMLVideoElement>("C");
    const pauseA = markPlaying(a);
    const pauseC = markPlaying(c);
    fireEvent.play(b);
    expect(pauseA).toHaveBeenCalledTimes(1);
    expect(pauseC).toHaveBeenCalledTimes(1);

    const pauseB = markPlaying(b);
    await act(async () => view.unmount());
    expect(pauseB).toHaveBeenCalled();
  });
});
