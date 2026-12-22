const WIB_TIME_ZONE = 'Asia/Jakarta';

const parseTimestamp = (value) => {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value !== 'string' || value.trim() === '') return null;

  const timestamp = value.trim();
  const includesTime = /[T ]\d{2}:\d{2}/.test(timestamp);
  const includesZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(timestamp);
  const normalizedTimestamp =
    includesTime && !includesZone
      ? `${timestamp.replace(' ', 'T')}Z`
      : timestamp;
  const parsed = new Date(normalizedTimestamp);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export function formatWIBDateTime(value, { includeYear = true } = {}) {
  const date = parseTimestamp(value);
  if (!date) return '-';

  return new Intl.DateTimeFormat('id-ID', {
    timeZone: WIB_TIME_ZONE,
    day: '2-digit',
    month: 'short',
    ...(includeYear ? { year: 'numeric' } : {}),
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'short',
  }).format(date);
}
