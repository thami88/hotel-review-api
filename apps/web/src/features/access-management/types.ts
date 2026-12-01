export interface ManagementPage<T> {
  items: T[];
  nextCursor: string | null;
}

export interface HotelMember {
  id: string;
  hotelId: string;
  role: "ADMIN";
  isActive: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    platformRole: "USER" | "SUPER_ADMIN";
    isActive: boolean;
    deletedAt: string | null;
  };
}

export interface AdminInvitationItem {
  id: string;
  email: string;
  createdAt: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  status: "PENDING" | "EXPIRED" | "ACCEPTED" | "REVOKED";
}
