import type { Request } from 'express';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  platformRole: 'USER' | 'SUPER_ADMIN';
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
}
