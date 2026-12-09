import type { RoleName } from '../lib/domain';

declare global {
  namespace Express {
    interface AuthUser {
      id: number;
      email: string;
      fullName: string;
      roles: RoleName[];
      emailVerified: boolean;
    }
    interface Request {
      user?: AuthUser;
    }
  }
}

export {};
