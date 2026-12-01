export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  platformRole: "USER" | "SUPER_ADMIN";
}

export interface HotelSummary {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  deletedAt: string | null;
}

export interface HotelListResponse {
  items: HotelSummary[];
  nextCursor: string | null;
}
