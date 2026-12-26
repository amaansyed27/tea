import { z } from "zod";

export type Tool = {
  name: string;
  description: string;
  schema: z.ZodObject;
  /** True when the call can't change the app or anything on disk. */
  reads: boolean;
  run: (input: any) => unknown;
};
export function tool<S extends z.ZodRawShape>(
  name: string,
  description: string,
  shape: S,
  run: (input: z.output<z.ZodObject<S>>) => unknown,
  { reads = false } = {},
): Tool {
  return {
    name: "tea_" + name,
    description,
    schema: z.strictObject(shape) as unknown as z.ZodObject,
    reads,
    run,
  };
}
export const point = z.object({
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
});
export const inputSchema = (t: Tool) => {
  const { $schema, ...schema } = z.toJSONSchema(t.schema, { io: "input" });
  return schema as { type: "object" };
};
