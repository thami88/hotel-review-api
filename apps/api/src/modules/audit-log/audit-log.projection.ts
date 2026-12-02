import type { Prisma } from '../../generated/prisma/client.js';

const fieldsByEntity = new Map<string, readonly string[]>([
  [
    'Review',
    [
      'rating',
      'visibility',
      'version',
      'deletedAt',
      'deletedBy',
      'deleteReason',
      'invitationId',
    ],
  ],
  ['ReviewInvitation', ['expiresAt', 'usedAt', 'revokedAt', 'reviewId']],
  [
    'AdminInvitation',
    [
      'expiresAt',
      'targetUserId',
      'invitedBy',
      'acceptedAt',
      'acceptedBy',
      'revokedAt',
      'revokedBy',
      'membershipId',
      'cause',
    ],
  ],
  [
    'HotelMembership',
    [
      'isActive',
      'version',
      'role',
      'userId',
      'invitationId',
      'invitedBy',
      'revokedInvitationCount',
    ],
  ],
  ['Hotel', ['name', 'slug', 'isActive', 'deletedAt']],
  ['User', ['platformRole', 'isActive', 'deletedAt', 'invitationId']],
]);

function asObject(
  value: Prisma.JsonValue | undefined,
): Prisma.JsonObject | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value;
  }

  return null;
}

function selectScalars(
  source: Prisma.JsonObject,
  fields: readonly string[],
): Prisma.JsonObject {
  const result: Prisma.JsonObject = {};

  for (const field of fields) {
    const value = source[field];

    if (
      value === null ||
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      result[field] = value;
    }
  }

  return result;
}

export function projectAuditChanges(
  entityType: string,
  changes: Prisma.JsonValue,
): Prisma.JsonObject | null {
  const source = asObject(changes);
  const fields = fieldsByEntity.get(entityType);

  if (!source || !fields) return null;

  const result = selectScalars(source, fields);

  for (const key of ['before', 'after']) {
    const state = asObject(source[key]);

    if (state) {
      const selected = selectScalars(state, fields);

      if (Object.keys(selected).length > 0) {
        result[key] = selected;
      }
    }
  }

  return Object.keys(result).length > 0 ? result : null;
}
