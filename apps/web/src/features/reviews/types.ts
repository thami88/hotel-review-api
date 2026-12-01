export interface ReviewItem {
  id: string;
  displayName: string;
  rating: number;
  comment: string;
  visibility: "PUBLISHED" | "HIDDEN";
  version: number;
  createdAt: string;
  deletedAt: string | null;
  deletedBy: string | null;
  deleteReason: string | null;
}

export interface ReviewListResponse {
  items: ReviewItem[];
  nextCursor: string | null;
}

export interface ReviewHistoryResponse {
  items: {
    id: string;
    actorType: "USER" | "GUEST" | "SYSTEM";
    actorId: string | null;
    action: string;
    reason: string | null;
    changes: unknown;
    createdAt: string;
  }[];
  nextCursor: string | null;
}
