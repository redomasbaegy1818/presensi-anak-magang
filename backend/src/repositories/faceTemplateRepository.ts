import type { FaceAuditAction } from '@prisma/client';
import { prisma } from '../lib/prisma.js';

export interface UpsertFaceTemplateInput {
  participantId: string;
  encryptedEmbedding: string;
  encryptionIv: string;
  encryptionAuthTag: string;
  detectorName: string;
  modelName: string;
  embeddingDim: number;
  qualityScore?: number | null;
}

/**
 * Stores or replaces the participant's encrypted face representation.
 * Never expose encryptedEmbedding, encryptionIv, or encryptionAuthTag via public APIs.
 */
export async function upsertProtectedFaceTemplate(
  input: UpsertFaceTemplateInput,
) {
  return prisma.faceTemplate.upsert({
    where: { participantId: input.participantId },
    create: {
      participantId: input.participantId,
      encryptedEmbedding: input.encryptedEmbedding,
      encryptionIv: input.encryptionIv,
      encryptionAuthTag: input.encryptionAuthTag,
      detectorName: input.detectorName,
      modelName: input.modelName,
      embeddingDim: input.embeddingDim,
      qualityScore: input.qualityScore ?? null,
    },
    update: {
      encryptedEmbedding: input.encryptedEmbedding,
      encryptionIv: input.encryptionIv,
      encryptionAuthTag: input.encryptionAuthTag,
      detectorName: input.detectorName,
      modelName: input.modelName,
      embeddingDim: input.embeddingDim,
      qualityScore: input.qualityScore ?? null,
    },
    select: {
      id: true,
      participantId: true,
      detectorName: true,
      modelName: true,
      embeddingDim: true,
      registeredAt: true,
      updatedAt: true,
    },
  });
}

/**
 * Internal-only helper used exclusively by server-side face verification.
 */
export async function getProtectedFaceTemplateForVerification(
  participantId: string,
) {
  return prisma.faceTemplate.findUnique({
    where: { participantId },
    select: {
      id: true,
      participantId: true,
      encryptedEmbedding: true,
      encryptionIv: true,
      encryptionAuthTag: true,
      detectorName: true,
      modelName: true,
      embeddingDim: true,
    },
  });
}

/**
 * Internal-only helper used during registration to detect duplicate faces across accounts.
 */
export async function listOtherProtectedFaceTemplates(
  excludeParticipantId: string,
) {
  return prisma.faceTemplate.findMany({
    where: {
      participantId: { not: excludeParticipantId },
    },
    select: {
      id: true,
      participantId: true,
      encryptedEmbedding: true,
      encryptionIv: true,
      encryptionAuthTag: true,
      modelName: true,
      embeddingDim: true,
    },
  });
}

export async function deleteProtectedFaceTemplate(
  participantId: string,
): Promise<boolean> {
  const deleted = await prisma.faceTemplate.deleteMany({
    where: { participantId },
  });
  return deleted.count > 0;
}

export async function createFaceAuditLog(input: {
  participantId: string;
  actorUserId?: string | null;
  action: FaceAuditAction;
  reason?: string | null;
  modelName?: string | null;
  qualityScore?: number | null;
}) {
  return prisma.faceAuditLog.create({
    data: {
      participantId: input.participantId,
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      reason: input.reason ?? null,
      modelName: input.modelName ?? null,
      qualityScore: input.qualityScore ?? null,
    },
  });
}

export async function listFaceAuditLogsForParticipant(
  participantId: string,
  limit: number = 15,
) {
  return prisma.faceAuditLog.findMany({
    where: { participantId },
    orderBy: [{ createdAt: 'desc' }],
    take: limit,
    select: {
      id: true,
      action: true,
      reason: true,
      modelName: true,
      qualityScore: true,
      createdAt: true,
      actorUser: {
        select: {
          email: true,
          username: true,
          role: true,
        },
      },
    },
  });
}
