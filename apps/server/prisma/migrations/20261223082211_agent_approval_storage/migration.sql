BEGIN;

ALTER TABLE "conversations"
ADD COLUMN "approval_request_id" TEXT,
ADD COLUMN "approval_state" TEXT;

CREATE UNIQUE INDEX "conversations_approval_request_id_key"
ON "conversations"("approval_request_id");

ALTER TABLE "conversations"
ADD CONSTRAINT "conversations_approval_pair_check"
CHECK (
    (
        "approval_request_id" IS NULL
        AND "approval_state" IS NULL
    )
    OR
    (
        "approval_request_id" IS NOT NULL
        AND "approval_state" IS NOT NULL
    )
);

COMMIT;
