-- CreateEnum
CREATE TYPE "FaceAuditAction" AS ENUM ('INITIAL_ENROLL', 'SELF_UPDATE', 'ADMIN_RESET');

-- CreateTable
CREATE TABLE "FaceAuditLog" (
    "id" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "actorUserId" TEXT,
    "action" "FaceAuditAction" NOT NULL,
    "reason" TEXT,
    "modelName" TEXT,
    "qualityScore" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FaceAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FaceAuditLog_participantId_idx" ON "FaceAuditLog"("participantId");

-- CreateIndex
CREATE INDEX "FaceAuditLog_createdAt_idx" ON "FaceAuditLog"("createdAt");

-- AddForeignKey
ALTER TABLE "FaceAuditLog" ADD CONSTRAINT "FaceAuditLog_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "Participant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FaceAuditLog" ADD CONSTRAINT "FaceAuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
