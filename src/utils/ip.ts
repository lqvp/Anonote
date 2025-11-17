import type { Request } from 'express';

const trustForwarded =
  (process.env.TRUST_X_FORWARDED_FOR || '').toLowerCase() === 'true' ||
  (process.env.TRUST_X_FORWARDED_FOR || '').trim() === '1' ||
  (process.env.TRUST_X_FORWARDED_FOR || '').toLowerCase() === 'yes';

export function getRequestIp(req: Request): string {
  if (trustForwarded) {
    const forwarded = req.headers['x-forwarded-for'];
    if (Array.isArray(forwarded) && forwarded.length > 0) {
      return forwarded[0].split(',')[0].trim();
    }
    if (typeof forwarded === 'string' && forwarded.length > 0) {
      return forwarded.split(',')[0].trim();
    }
  }

  const remote = req.socket.remoteAddress || req.ip || '';
  if (remote.startsWith('::ffff:')) {
    return remote.substring(7);
  }
  return remote;
}
