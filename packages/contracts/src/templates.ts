import { z } from 'zod';
import { MAX_ID_STRING, MAX_STRING, MAX_TITLE } from './primitives.ts';

export const MAX_TEMPLATE_FIELDS = 50;
export const MAX_TEMPLATE_OPTIONS = 20;

const templateFieldBase = {
  id: z.string().max(MAX_ID_STRING),
  label: z.string().min(1).max(MAX_TITLE),
  required: z.boolean().optional(),
};

// Routine note-template fields.
export const TemplateFieldSchema = z.discriminatedUnion('type', [
  z.object({ ...templateFieldBase, type: z.literal('text') }),
  z.object({ ...templateFieldBase, type: z.literal('long_text') }),
  z.object({
    ...templateFieldBase,
    type: z.literal('number'),
    unit: z.string().max(MAX_STRING).optional(),
  }),
  z.object({
    ...templateFieldBase,
    type: z.literal('select'),
    options: z.array(z.string().max(MAX_STRING)).min(1).max(MAX_TEMPLATE_OPTIONS),
  }),
  z.object({
    ...templateFieldBase,
    type: z.literal('multi_select'),
    options: z.array(z.string().max(MAX_STRING)).min(1).max(MAX_TEMPLATE_OPTIONS),
  }),
  z.object({ ...templateFieldBase, type: z.literal('checkbox') }),
  z.object({ ...templateFieldBase, type: z.literal('rating') }),
  z.object({ ...templateFieldBase, type: z.literal('duration') }),
]);
export type TemplateField = z.infer<typeof TemplateFieldSchema>;

export const TemplateFieldsSchema = z.array(TemplateFieldSchema).max(MAX_TEMPLATE_FIELDS);

export const MAX_TEMPLATE_VALUES_KEYS = 50;
export const MAX_TEMPLATE_VALUE_CHARS = 10_000;

// Values keyed by field id; type varies per field type.
export const TemplateValuesSchema = z
  .record(z.string().max(MAX_ID_STRING), z.unknown())
  .superRefine((values, ctx) => {
    const keys = Object.keys(values);
    if (keys.length > MAX_TEMPLATE_VALUES_KEYS) {
      ctx.addIssue({
        code: 'custom',
        message: `templateValues must have at most ${MAX_TEMPLATE_VALUES_KEYS} keys`,
      });
      return;
    }
    for (const v of Object.values(values)) {
      if (typeof v === 'string' && v.length > MAX_TEMPLATE_VALUE_CHARS) {
        ctx.addIssue({
          code: 'custom',
          message: `templateValues entries must be at most ${MAX_TEMPLATE_VALUE_CHARS} characters`,
        });
        return;
      }
      if (
        Array.isArray(v) &&
        v.some((x) => typeof x === 'string' && x.length > MAX_TEMPLATE_VALUE_CHARS)
      ) {
        ctx.addIssue({
          code: 'custom',
          message: `templateValues entries must be at most ${MAX_TEMPLATE_VALUE_CHARS} characters`,
        });
        return;
      }
    }
  });
export type TemplateValues = z.infer<typeof TemplateValuesSchema>;
