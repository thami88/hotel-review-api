import { BadRequestException } from '@nestjs/common';
import { isUUID } from 'class-validator';

export function encodeReviewCursor(
  hotelId: string,
  review: {
    id: string;
    createdAt: Date;
  },
): string {
  return Buffer.from(
    JSON.stringify({
      version: 1,
      hotelId,
      id: review.id,
      createdAt: review.createdAt.toISOString(),
    }),
  ).toString('base64url');
}

export function decodeReviewCursor(
  cursor: string | undefined,
  hotelId: string,
): { id: string; createdAt: Date } | null {
  if (!cursor) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    );

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Invalid cursor');
    }

    const value = parsed as Record<string, unknown>;

    if (
      value.version !== 1 ||
      value.hotelId !== hotelId ||
      typeof value.id !== 'string' ||
      !isUUID(value.id) ||
      typeof value.createdAt !== 'string'
    ) {
      throw new Error('Invalid cursor');
    }

    const createdAt = new Date(value.createdAt);

    if (
      !Number.isFinite(createdAt.getTime()) ||
      createdAt.toISOString() !== value.createdAt
    ) {
      throw new Error('Invalid cursor');
    }

    return {
      id: value.id,
      createdAt,
    };
  } catch {
    throw new BadRequestException('Invalid pagination cursor');
  }
}
