import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from "node:crypto";

import { z } from "zod";

import {
  prisma,
} from "../../lib/prisma.js";

import type {
  PendingAgentApproval,
} from "./agent.types.js";

// =====================================================
// CONTROLLED APPROVAL STORAGE ERRORS
// =====================================================

export class ApprovalStoreError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);

    this.name = "ApprovalStoreError";
  }
}

// =====================================================
// APPROVAL CONTEXT
// =====================================================

export interface ApprovalStoreContext {
  userId: string;

  conversationId: string;
}

const contextSchema = z.object({
  userId: z.string().uuid(),

  conversationId: z.string().uuid(),
}).strict();

// =====================================================
// PRIVATE CONFIRMATION VALIDATION
// =====================================================

const confirmationSchema = z.string()
  .regex(/^[A-Za-z0-9_-]{43}$/);

const commonFields = {
  userId: z.string().uuid(),

  conversationId: z.string().uuid(),

  expiresAt: z.iso.datetime(),
};

const orderFields = {
  confirmationId: confirmationSchema,

  cartId: z.string().min(1),

  cartVersion: z.number()
    .int()
    .nonnegative(),

  totalAmount: z.number()
    .int()
    .nonnegative(),
};

// =====================================================
// PENDING APPROVAL SCHEMA
// =====================================================

const pendingApprovalSchema =
  z.discriminatedUnion("stage", [
    z.object({
      ...commonFields,

      ...orderFields,

      stage: z.literal(
        "AWAITING_ORDER_APPROVAL"
      ),

      requiresDoubleApproval: z.boolean(),
    }).strict(),

    z.object({
      ...commonFields,

      ...orderFields,

      stage: z.literal(
        "AWAITING_SECOND_APPROVAL"
      ),

      secondApprovalId: confirmationSchema,
    }).strict(),

    z.object({
      ...commonFields,

      stage: z.literal(
        "AWAITING_CANCELLATION_APPROVAL"
      ),

      orderId: z.string().uuid(),

      reason: z.string()
        .trim()
        .min(1)
        .max(300)
        .optional(),
    }).strict(),
  ]);

// =====================================================
// ENCRYPTION KEY
// =====================================================

function getApprovalEncryptionKey(): Buffer {
  const key = process.env.AGENT_APPROVAL_KEY;

  if (
    !key ||
    !/^[a-fA-F0-9]{64}$/.test(key)
  ) {
    throw new ApprovalStoreError(
      "INVALID_APPROVAL_CONFIGURATION",
      "Approval storage is not configured."
    );
  }

  return Buffer.from(key, "hex");
}

// =====================================================
// CONTEXT VALIDATION
// =====================================================

function validateContext(
  context: ApprovalStoreContext
): ApprovalStoreContext {
  const validation = contextSchema.safeParse({
    userId: context.userId,

    conversationId: context.conversationId,
  });

  if (!validation.success) {
    throw new ApprovalStoreError(
      "INVALID_APPROVAL_CONTEXT",
      "An authenticated conversation is required."
    );
  }

  return validation.data;
}

// =====================================================
// APPROVAL STATE VALIDATION
// =====================================================

function validateApproval(
  context: ApprovalStoreContext,
  input: unknown
): PendingAgentApproval {
  const validation =
    pendingApprovalSchema.safeParse(input);

  if (!validation.success) {
    throw new ApprovalStoreError(
      "INVALID_APPROVAL_DATA",
      "The approval information is invalid."
    );
  }

  const approval = validation.data;

  if (
    approval.userId !== context.userId ||
    approval.conversationId !==
      context.conversationId
  ) {
    throw new ApprovalStoreError(
      "APPROVAL_OWNERSHIP_MISMATCH",
      "The approval is unavailable."
    );
  }

  if (
    approval.stage ===
      "AWAITING_ORDER_APPROVAL" &&
    approval.requiresDoubleApproval !==
      (approval.totalAmount > 2000)
  ) {
    throw new ApprovalStoreError(
      "INVALID_APPROVAL_AMOUNT",
      "The order approval amount is inconsistent."
    );
  }

  if (
    approval.stage ===
      "AWAITING_SECOND_APPROVAL" &&
    approval.totalAmount <= 2000
  ) {
    throw new ApprovalStoreError(
      "INVALID_SECOND_APPROVAL",
      "A second approval is unavailable."
    );
  }

  if (
    approval.stage ===
    "AWAITING_CANCELLATION_APPROVAL"
  ) {
    const { reason, ...remaining } = approval;

    return {
      ...remaining,

      ...(reason !== undefined
        ? { reason }
        : {}),
    };
  }

  return approval;
}

// =====================================================
// AUTHENTICATED ENCRYPTION CONTEXT
// =====================================================

function createApprovalAAD(
  context: ApprovalStoreContext,
  approvalRequestId: string
): Buffer {
  return Buffer.from(
    JSON.stringify([
      "twiggy-approval-v1",
      context.userId,
      context.conversationId,
      approvalRequestId,
    ]),
    "utf8"
  );
}

// =====================================================
// ENCRYPT PRIVATE APPROVAL INFORMATION
// =====================================================

function encryptApproval(
  context: ApprovalStoreContext,
  approvalRequestId: string,
  approval: PendingAgentApproval
): string {
  const key = getApprovalEncryptionKey();

  const iv = randomBytes(12);

  const cipher = createCipheriv(
    "aes-256-gcm",
    key,
    iv
  );

  cipher.setAAD(
    createApprovalAAD(
      context,
      approvalRequestId
    )
  );

  const encrypted = Buffer.concat([
    cipher.update(
      JSON.stringify(approval),
      "utf8"
    ),

    cipher.final(),
  ]);

  const authenticationTag =
    cipher.getAuthTag();

  return [
    "v1",

    iv.toString("base64url"),

    authenticationTag.toString("base64url"),

    encrypted.toString("base64url"),
  ].join(".");
}

// =====================================================
// DECRYPT PRIVATE APPROVAL INFORMATION
// =====================================================

function decryptApproval(
  context: ApprovalStoreContext,
  approvalRequestId: string,
  encryptedState: string
): PendingAgentApproval {
  const key = getApprovalEncryptionKey();

  try {
    const parts = encryptedState.split(".");

    const [
      version,
      ivValue,
      tagValue,
      encryptedValue,
    ] = parts;

    if (
      parts.length !== 4 ||
      version !== "v1" ||
      !ivValue ||
      !tagValue ||
      !encryptedValue
    ) {
      throw new Error("INVALID_FORMAT");
    }

    const iv = Buffer.from(
      ivValue,
      "base64url"
    );

    const authenticationTag = Buffer.from(
      tagValue,
      "base64url"
    );

    const encrypted = Buffer.from(
      encryptedValue,
      "base64url"
    );

    if (
      iv.length !== 12 ||
      authenticationTag.length !== 16
    ) {
      throw new Error("INVALID_ENCRYPTION_DATA");
    }

    const decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      iv
    );

    decipher.setAAD(
      createApprovalAAD(
        context,
        approvalRequestId
      )
    );

    decipher.setAuthTag(authenticationTag);

    const decrypted = Buffer.concat([
      decipher.update(encrypted),

      decipher.final(),
    ]).toString("utf8");

    const parsed: unknown =
      JSON.parse(decrypted);

    return validateApproval(
      context,
      parsed
    );
  } catch {
    throw new ApprovalStoreError(
      "APPROVAL_DECRYPTION_FAILED",
      "The approval could not be verified. Request a fresh confirmation."
    );
  }
}

// =====================================================
// SAVE A PENDING APPROVAL
// =====================================================

export async function savePendingApproval(
  context: ApprovalStoreContext,
  input: PendingAgentApproval
): Promise<string> {
  const verified = validateContext(context);

  const approval = validateApproval(
    verified,
    input
  );

  if (
    Date.parse(approval.expiresAt) <= Date.now()
  ) {
    throw new ApprovalStoreError(
      "APPROVAL_EXPIRED",
      "The approval has already expired."
    );
  }

  const approvalRequestId = randomUUID();

  const encryptedState = encryptApproval(
    verified,
    approvalRequestId,
    approval
  );

  const saved =
    await prisma.conversation.updateMany({
      where: {
        id: verified.conversationId,

        userId: verified.userId,

        user: {
          isActive: true,
        },

        // Never overwrite an approval created
        // by a competing operation.
        approvalRequestId: null,

        approvalState: null,
      },

      data: {
        approvalRequestId,

        approvalState: encryptedState,
      },
    });

  if (saved.count !== 1) {
    throw new ApprovalStoreError(
      "APPROVAL_SAVE_CONFLICT",
      "A pending approval already exists or the conversation is unavailable."
    );
  }

  return approvalRequestId;
}

// =====================================================
// CLEAR A PENDING APPROVAL
// =====================================================

export async function clearPendingApproval(
  context: ApprovalStoreContext
): Promise<void> {
  const verified = validateContext(context);

  const existing =
    await prisma.conversation.findFirst({
      where: {
        id: verified.conversationId,

        userId: verified.userId,

        user: {
          isActive: true,
        },
      },

      select: {
        approvalRequestId: true,
      },
    });

  if (!existing) {
    throw new ApprovalStoreError(
      "CONVERSATION_NOT_FOUND",
      "The conversation is unavailable."
    );
  }

  if (existing.approvalRequestId === null) {
    return;
  }

  const cleared =
    await prisma.conversation.updateMany({
      where: {
        id: verified.conversationId,

        userId: verified.userId,

        approvalRequestId:
          existing.approvalRequestId,
      },

      data: {
        approvalRequestId: null,

        approvalState: null,
      },
    });

  if (cleared.count !== 1) {
    throw new ApprovalStoreError(
      "APPROVAL_STATE_CHANGED",
      "The approval changed during this operation."
    );
  }
}

// =====================================================
// GET CUSTOMER-FACING APPROVAL REFERENCE
// =====================================================

// Return only the external approval reference.
// Never return private commerce credentials.

export async function getPendingApprovalReference(
  context: ApprovalStoreContext
) {
  const verified = validateContext(context);

  const conversation =
    await prisma.conversation.findFirst({
      where: {
        id: verified.conversationId,

        userId: verified.userId,

        user: {
          isActive: true,
        },
      },

      select: {
        approvalRequestId: true,

        approvalState: true,
      },
    });

  if (
    !conversation ||
    !conversation.approvalRequestId ||
    !conversation.approvalState
  ) {
    return null;
  }

  const approval = decryptApproval(
    verified,
    conversation.approvalRequestId,
    conversation.approvalState
  );

  if (
    Date.parse(approval.expiresAt) <= Date.now()
  ) {
    await prisma.conversation.updateMany({
      where: {
        id: verified.conversationId,

        userId: verified.userId,

        approvalRequestId:
          conversation.approvalRequestId,
      },

      data: {
        approvalRequestId: null,

        approvalState: null,
      },
    });

    return null;
  }

  return {
    approvalRequestId:
      conversation.approvalRequestId,

    stage: approval.stage,

    expiresAt: approval.expiresAt,
  };
}

// =====================================================
// ATOMIC SINGLE-USE APPROVAL CONSUMPTION
// =====================================================

export async function consumePendingApproval(
  context: ApprovalStoreContext,
  approvalRequestId: string
): Promise<PendingAgentApproval | null> {
  const verified = validateContext(context);

  const reference = z.string()
    .uuid()
    .safeParse(approvalRequestId);

  if (!reference.success) {
    return null;
  }

  const conversation =
    await prisma.conversation.findFirst({
      where: {
        id: verified.conversationId,

        userId: verified.userId,

        approvalRequestId: reference.data,

        user: {
          isActive: true,
        },
      },

      select: {
        approvalState: true,
      },
    });

  if (!conversation?.approvalState) {
    return null;
  }

  const approval = decryptApproval(
    verified,
    reference.data,
    conversation.approvalState
  );

  // Only one concurrent request can clear
  // the matching approval reference.
  const consumed =
    await prisma.conversation.updateMany({
      where: {
        id: verified.conversationId,

        userId: verified.userId,

        approvalRequestId: reference.data,

        approvalState:
          conversation.approvalState,

        user: {
          isActive: true,
        },
      },

      data: {
        approvalRequestId: null,

        approvalState: null,
      },
    });

  if (consumed.count !== 1) {
    return null;
  }

  if (
    Date.parse(approval.expiresAt) <= Date.now()
  ) {
    return null;
  }

  return approval;
}