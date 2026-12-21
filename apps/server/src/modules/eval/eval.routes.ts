import { Router } from "express";
import { rateLimit } from "express-rate-limit";

import { profileSchema } from "../auth/auth.schema.js";

import {
  createEvaluationUser,
} from "./eval.service.js";

export const evalRouter = Router();

const evalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,

  message: {
    error: "Too many evaluation requests.",
  },
});

evalRouter.post("/token", evalLimiter, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  const validation = profileSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      error: "Invalid evaluation profile.",

      fields: validation.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });

    return;
  }

  const result = await createEvaluationUser(
    validation.data
  );

  res.status(200).json({
    token: result.token,
  });
});