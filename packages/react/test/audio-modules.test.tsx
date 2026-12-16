import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createExample } from "@nibblearn/core/examples";
import { ModuleRenderer } from "../src/ModuleRenderer";

const clip = { src: "/media/clip.mp3", title: "Clip" };

describe("audio in other modules", () => {
  it("story-cards shows the card's clip and reports the first play", () => {
    const config = createExample("story-cards");
    config.content.cards[0] = { ...config.content.cards[0]!, audio: clip };
    const onEvent = vi.fn();
    render(<ModuleRenderer config={config} onEvent={onEvent} />);
    const player = screen.getByLabelText("Clip");
    expect(player.tagName).toBe("AUDIO");
    fireEvent.play(player);
    const play = onEvent.mock.calls
      .map((c) => c[0])
      .find((e) => e.payload?.action === "play-audio");
    expect(play?.payload.cardIndex).toBe(0);
  });

  it("fill-blanks shows the clip above the text", () => {
    const config = createExample("fill-blanks");
    config.content.audio = clip;
    render(<ModuleRenderer config={config} />);
    const player = screen.getByLabelText("Clip");
    const text = document.querySelector(".nb-fill__text")!;
    expect(player.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
