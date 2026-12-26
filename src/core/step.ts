import { z } from "zod";

export const MAX_STEPS = 300;
const roles = [
  "button",
  "textbox",
  "link",
  "checkbox",
  "combobox",
  "menuitem",
  "tab",
  "heading",
  "radio",
  "switch",
  "searchbox",
  "option",
  "listitem",
  "menuitemcheckbox",
  "menuitemradio",
  "treeitem",
  "slider",
  "img",
  "cell",
  "gridcell",
  "columnheader",
  "dialog",
  "text",
] as const;
const keys = [
  "Enter",
  "Escape",
  "Tab",
  "Shift+Tab",
  "ArrowDown",
  "ArrowUp",
  "ArrowLeft",
  "ArrowRight",
  "Backspace",
  "Space",
] as const;
const selector = {
  role: z.enum(roles),
  name: z.string().max(300),
  id: z.string().optional(),
  nth: z.number().int().min(1).optional(),
};
const value = z.string().max(4096);
const exact = z.discriminatedUnion("op", [
  z.object({ op: z.literal("click"), ...selector }),
  z.object({ op: z.literal("fill"), ...selector, value }),
  z.object({ op: z.literal("press"), key: z.enum(keys) }),
  z.object({ op: z.literal("wait"), ms: z.number().int().min(100).max(30000) }),
  z.object({ op: z.literal("reload") }),
  z.object({ op: z.literal("restart") }),
  z.object({ op: z.literal("visible"), ...selector }),
  z.object({ op: z.literal("gone"), ...selector }),
  z.object({ op: z.literal("value"), ...selector, value }),
]);
export type Step = z.infer<typeof exact>;
/**
 * One flat object for agents, checked against the exact shape for each op.
 * A union says the same in three times the tokens, and some clients reject it.
 */
export const step = z
  .strictObject({
    op: z
      .enum(exact.options.map((o) => o.shape.op.value))
      .describe(
        "Actions: click, fill (also picks a dropdown option), press, wait, reload (web), restart (Windows, Android). Checks: visible, gone (seen before, now not there), value.",
      ),
    role: selector.role.optional(),
    name: selector.name
      .optional()
      .describe("The whole name, exactly as in the view"),
    id: selector.id.describe("Windows AutomationId or Android resource ID"),
    nth: selector.nth.describe(
      "Which match, from 1, when several share a name",
    ),
    value: value.optional().describe("Text for fill, or the expected value"),
    key: z.enum(keys).optional(),
    ms: z.number().optional().describe("For wait, 100 to 30000"),
  })
  .transform((input, ctx): Step => {
    const { data, error } = exact.safeParse(input);
    for (const i of error?.issues ?? [])
      ctx.addIssue({
        code: "custom",
        path: i.path,
        message:
          i.path.length && !(String(i.path[0]) in input)
            ? "needed for " + input.op
            : i.message,
      });
    return data ?? z.NEVER;
  });
/** How a step reads in the log and under the video. */
export function title(s: Step, target: string) {
  if ("name" in s) return s.role + " · " + s.name;
  if (s.op === "press") return s.key;
  return s.op === "wait" ? s.ms + " ms" : target;
}
