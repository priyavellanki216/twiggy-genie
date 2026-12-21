import { z } from "zod";

const confirmationTokenSchema = z
  .string()
  .regex(
    /^[A-Za-z0-9_-]{43}$/,
    "Invalid confirmation token format."
  );

export const placeOrderSchema = z.object({
  confirmationId: confirmationTokenSchema,

  secondApprovalId:
    confirmationTokenSchema.optional(),
}).strict();

export type PlaceOrderInput = z.infer<
  typeof placeOrderSchema
>;