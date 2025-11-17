import 'express-serve-static-core';
import type { User } from '../entities/User';

declare global {
  namespace Express {
    interface Request {
      currentUser?: User | null;
    }
  }
}
