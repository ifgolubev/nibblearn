import { describe, expect, it } from "vitest";
import { Ajv2020 } from "ajv/dist/2020.js";
import {
  SAFE_AUDIO_SRC_PATTERN,
  audioSchema,
  getModuleJsonSchema,
  isSafeAudioSrc,
  moduleToText,
  validateModule,
} from "../src";

/** The config from the audio spec: an externally graded quiz with a clip on the question. */
const quiz = (audio?: unknown) => ({
  id: "quiz-42",
  type: "choice-challenge",
  content: {
    questions: [
      {
        prompt: "What does the client ask for at the end of the call?",
        context: "Choose one answer",
        ...(audio === undefined ? {} : { audio }),
        mode: "single",
        options: [
          { id: "q0-o0", text: "A revised media plan" },
          { id: "q0-o1", text: "A lower fee" },
        ],
      },
    ],
  },
  behavior: { evaluation: "external", shuffleOptions: false, showCounter: true },
  appearance: { hideHeader: true },
});
const clip = {
  src: "asset:uploads/550e8400-e29b-41d4-a716-446655440000/client_call.mp3",
  title: "Client call, last minute",
  transcript: "Thanks. Could you send a revised media plan by Friday?",
};

const cases: [string, unknown, boolean][] = [
  ["no audio", undefined, true],
  ["an asset reference", clip, true],
  ["an https URL", { src: "https://cdn.example/call.mp3" }, true],
  ["a relative path", { src: "/media/call.mp3", caption: "Recorded with permission" }, true],
  ["a blob URL", { src: "blob:https://app.example/1b2c" }, true],
  ["javascript:", { src: "javascript:alert(1)" }, false],
  ["vbscript:", { src: "vbscript:msgbox(1)" }, false],
  ["a data: URI", { src: "data:audio/mpeg;base64,AAAA" }, false],
  ["an empty src", { src: "" }, false],
  ["a missing src", { title: "No file" }, false],
];

describe("audio in choice-challenge", () => {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  const jsonSchema = ajv.compile(getModuleJsonSchema("choice-challenge")!);

  it.each(cases)("%s: Zod and the JSON Schema agree", (_, audio, ok) => {
    expect(validateModule(quiz(audio)).success).toBe(ok);
    expect(jsonSchema(quiz(audio))).toBe(ok);
  });

  it("keeps the clip in the parsed config and puts its transcript in the text export", () => {
    const parsed = validateModule(quiz(clip));
    expect(parsed.success && parsed.data.type === "choice-challenge").toBe(true);
    const text = moduleToText(quiz(clip) as never);
    expect(text).toContain("Audio: Client call, last minute");
    expect(text).toContain("Transcript: Thanks.");
  });
});

describe("audio src", () => {
  const re = new RegExp(SAFE_AUDIO_SRC_PATTERN);
  it.each([
    "https://cdn.example/a.mp3",
    "//cdn.example/a.mp3",
    "./a.mp3",
    "asset:a/b.mp3",
    "blob:https://x/1",
    "data:audio/mpeg;base64,AAAA",
    " DATA:audio/wav;base64,AAAA",
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "vbscript:x",
    "file:///etc/passwd",
    "asset:",
    "",
  ])("%j: the pattern matches isSafeAudioSrc", (value) => {
    expect(re.test(value)).toBe(isSafeAudioSrc(value));
  });

  it("other modules accept a clip too", () => {
    expect(audioSchema.safeParse(clip).success).toBe(true);
    for (const type of ["story-cards", "fill-blanks"]) {
      const text = JSON.stringify(getModuleJsonSchema(type));
      expect(text).toContain('"audio"');
    }
  });
});
