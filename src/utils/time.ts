import { DateTime } from 'luxon';

export function formatToJst(value?: Date | string | null): string {
  if (!value) {
    return '';
  }

  const dt =
    value instanceof Date
      ? DateTime.fromJSDate(value, { zone: 'utc' })
      : DateTime.fromISO(value, { zone: 'utc' });

  if (!dt.isValid) {
    return '';
  }

  return dt.setZone('Asia/Tokyo').toFormat('yyyy-LL-dd HH:mm:ss');
}
