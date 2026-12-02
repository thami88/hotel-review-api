type AuditScalar = string | number | boolean | null;

export interface AuditEventItem {
  id: string;
  actorType: "USER" | "GUEST" | "SYSTEM";
  actorId: string | null;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string;
  reason: string | null;
  changes: Record<string, AuditScalar | Record<string, AuditScalar>> | null;
  createdAt: string;
}

export interface AuditLogResponse {
  items: AuditEventItem[];
  nextCursor: string | null;
}
