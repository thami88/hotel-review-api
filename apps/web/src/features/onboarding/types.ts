export interface OnboardingResult {
  hotel: {
    id: string;
    name: string;
    slug: string;
  };
  invitation: {
    id: string;
    url: string;
    expiresAt: string;
  };
}

export type ResolvedAdminInvitation =
  | {
      state: "ACCEPTED";
    }
  | {
      state: "READY";
      hotelName: string;
      email: string;
      existingAccount: boolean;
      expiresAt: string;
    };
