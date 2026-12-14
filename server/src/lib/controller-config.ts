import { z } from 'zod';

export const controllerButtonSchema = z.object({
  id: z.string().regex(/^[a-z0-9_-]{1,20}$/i, 'Button ids must be short alphanumeric names'),
  label: z.string().min(1).max(8),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

export const controllerConfigSchema = z.object({
  version: z.literal(1).default(1),
  layout: z.enum(['joystick', 'dpad', 'steer', 'gamepad']).default('joystick'),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  buttons: z.array(controllerButtonSchema).max(16).default([]),
  hints: z.string().max(140).optional(),
});

export type ControllerConfig = z.infer<typeof controllerConfigSchema>;

export const DEFAULT_CONTROLLER_CONFIG: ControllerConfig = {
  version: 1,
  layout: 'joystick',
  buttons: [
    { id: 'a', label: 'A' },
    { id: 'b', label: 'B' },
  ],
  hints: 'Move with the stick, use the buttons to dash.',
};

export function parseControllerConfig(value: unknown): ControllerConfig {
  const result = controllerConfigSchema.safeParse(value);
  if (!result.success) {
    throw new Error('Controller configuration is invalid: ' + result.error.issues.map((i) => i.message).join('; '));
  }
  return result.data;
}
