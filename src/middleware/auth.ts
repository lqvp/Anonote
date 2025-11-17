import type { NextFunction, Request, Response } from 'express';

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.currentUser) {
    return res.redirect('/login');
  }
  if (!req.currentUser.isAdmin) {
    return res.status(403).send('Forbidden');
  }
  return next();
}
