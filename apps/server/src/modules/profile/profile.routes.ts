import { Router } from "express";

import type {
  ErrorRequestHandler,
} from "express";

import {
  requireWebAuth,
} from "../../middleware/auth.middleware.js";

import type {
  AuthSession,
} from "../../middleware/auth.middleware.js";

import {
  updateProfileSchema,
  addressSchema,
} from "./profile.schema.js";

import {
  getProfile,
  updateProfile,
  addAddress,
  ProfileError,
} from "./profile.service.js";

export const profileRouter = Router();

// GET /api/profile
profileRouter.get(
  "/profile",
  requireWebAuth,
  async (_req, res) => {
    const auth = res.locals.auth as AuthSession;

    const customer = await getProfile(auth.userId);

    if (!customer?.profile) {
      res.status(404).json({
        success: false,
        error: {
          code: "PROFILE_NOT_FOUND",
          message: "Customer profile not found.",
        },
      });

      return;
    }

    res.status(200).json({
      success: true,
      data: customer,
    });
  }
);

// PATCH /api/profile
profileRouter.patch(
  "/profile",
  requireWebAuth,
  async (req, res) => {
    const auth = res.locals.auth as AuthSession;

    const validation =
      updateProfileSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,

        error: {
          code: "INVALID_PROFILE",
          message: "Invalid profile information.",

          fields: validation.error.issues.map(
            (issue) => ({
              field: issue.path.join("."),
              message: issue.message,
            })
          ),
        },
      });

      return;
    }

    const profile = await updateProfile(
      auth.userId,
      validation.data
    );

    res.status(200).json({
      success: true,
      data: profile,
    });
  }
);

// POST /api/addresses
profileRouter.post(
  "/addresses",
  requireWebAuth,
  async (req, res) => {
    const auth = res.locals.auth as AuthSession;

    const validation =
      addressSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,

        error: {
          code: "INVALID_ADDRESS",
          message: "Invalid delivery address.",

          fields: validation.error.issues.map(
            (issue) => ({
              field: issue.path.join("."),
              message: issue.message,
            })
          ),
        },
      });

      return;
    }

    const address = await addAddress(
      auth.userId,
      validation.data
    );

    res.status(201).json({
      success: true,
      data: address,
    });
  }
);

const profileErrorHandler: ErrorRequestHandler = (
  error,
  _req,
  res,
  next
) => {
  if (!(error instanceof ProfileError)) {
    next(error);
    return;
  }

  res.status(error.status).json({
    success: false,

    error: {
      code: error.code,
      message: error.message,
    },
  });
};

profileRouter.use(profileErrorHandler);