import { Router } from "express";
import { rateLimit } from "express-rate-limit";

import { Prisma } from "../../generated/prisma/client.js";

import {
  signupSchema,
  loginSchema,
} from "./auth.schema.js";

import {
  signupUser,
  loginUser,
  getCurrentUser,
  logoutUser,
} from "./auth.service.js";

import {
  requireWebAuth,
} from "../../middleware/auth.middleware.js";

import type {
  AuthSession,
} from "../../middleware/auth.middleware.js";

export const authRouter = Router();

const signupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,

  message: {
    success: false,
    error: {
      code: "RATE_LIMITED",
      message: "Too many requests. Please try again later.",
    },
  },
});

authRouter.post("/signup", signupLimiter, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  const validation = signupSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid registration details.",
        fields: validation.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      },
    });

    return;
  }

  try {
    const result = await signupUser(validation.data);

    res.status(201).json({
      success: true,
      data: result,
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      res.status(409).json({
        success: false,
        error: {
          code: "ACCOUNT_ALREADY_EXISTS",
          message: "An account with this email already exists.",
        },
      });

      return;
    }

    console.error(
      "Signup operation failed:",
      error instanceof Error ? error.name : "UnknownError"
    );

    res.status(500).json({
      success: false,
      error: {
        code: "SIGNUP_FAILED",
        message: "Unable to create the account.",
      },
    });
  }
});

// Login rate limiting
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,

  message: {
    success: false,
    error: {
      code: "RATE_LIMITED",
      message: "Too many login attempts. Try again later.",
    },
  },
});

// POST /api/auth/login
authRouter.post("/login", loginLimiter, async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  const validation = loginSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid login details.",
      },
    });

    return;
  }

  const result = await loginUser(validation.data);

  if (!result) {
    res.status(401).json({
      success: false,
      error: {
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password.",
      },
    });

    return;
  }

  res.status(200).json({
    success: true,
    data: result,
  });
});

// GET /api/auth/me
authRouter.get("/me", requireWebAuth, async (_req, res) => {
  const auth = res.locals.auth as AuthSession;

  const user = await getCurrentUser(auth.userId);

  if (!user) {
    res.status(401).json({
      success: false,
      error: {
        code: "INVALID_SESSION",
        message: "User session is unavailable.",
      },
    });

    return;
  }

  res.status(200).json({
    success: true,
    data: {
      user,
    },
  });
});

// POST /api/auth/logout
authRouter.post(
  "/logout",
  requireWebAuth,
  async (_req, res) => {
    const auth = res.locals.auth as AuthSession;

    await logoutUser(auth.userId, auth.tokenId);

    res.status(200).json({
      success: true,
      message: "Logged out successfully.",
    });
  }
);