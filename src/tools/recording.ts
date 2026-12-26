import { z } from "zod";
import { TeaError } from "../core/errors.ts";
import type { Session } from "../core/session.ts";
import { tool } from "../core/tool.ts";

export const recordingTools = (session: () => Session) => [
  tool(
    "record_start",
    "Start a silent MP4 of the open app, with each step captioned. tea_finish saves it. Prefer record on tea_start.",
    { fps: z.number().int().min(1).max(10).default(5) },
    ({ fps }) => session().record(fps),
  ),
  tool(
    "record_pause",
    "Pause or resume the recording. Paused time is left out.",
    { paused: z.boolean() },
    ({ paused }) => {
      const { recording } = session();
      if (!recording)
        throw new TeaError(
          "no_session",
          "Nothing is being recorded",
          "Start with tea_record_start.",
        );
      return recording.pause(paused);
    },
  ),
  tool(
    "record_stop",
    "Save the recording now and keep the app open, or discard it.",
    { discard: z.boolean().default(false) },
    ({ discard }) => session().stopRecording(discard),
  ),
];
