'use strict';
// All times are stored in UTC and shown in Malaysia time (UTC+8, no daylight saving).
const TZ = 'Asia/Kuala_Lumpur';
const OFFSET = '+08:00';

const fmt = (opts) => new Intl.DateTimeFormat('en-MY', { timeZone: TZ, ...opts });
const fDay = fmt({ day: 'numeric' });
const fMon = fmt({ month: 'short' });
const fWeekday = fmt({ weekday: 'short' });
const fTime = fmt({ hour: 'numeric', minute: '2-digit', hour12: true });
const fDate = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
const fDateYear = fmt({ day: 'numeric', month: 'short', year: 'numeric' });
const fParts = fmt({ year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });

const d = (v) => (v instanceof Date ? v : new Date(v));
const lower = (s) => s.replace(/\s?(AM|PM)$/i, (m) => ' ' + m.trim().toLowerCase()).replace(/ /g, ' ');

module.exports = {
  day: (v) => fDay.format(d(v)),
  month: (v) => fMon.format(d(v)),
  weekday: (v) => fWeekday.format(d(v)),
  time: (v) => lower(fTime.format(d(v))),
  date: (v) => fDate.format(d(v)).replace(',', ''),
  dateYear: (v) => fDateYear.format(d(v)),
  dateTime: (v) => `${fDate.format(d(v)).replace(',', '')}, ${lower(fTime.format(d(v)))}`,
  // "Today, 2:14 pm" / "Yesterday, 9:41 pm" / "Thu 10 Dec, 2:00 pm"
  relative(v) {
    const key = (x) => fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }).format(x);
    const now = new Date();
    const k = key(d(v));
    const t = lower(fTime.format(d(v)));
    if (k === key(now)) return `Today, ${t}`;
    if (k === key(new Date(now - 864e5))) return `Yesterday, ${t}`;
    return `${fDate.format(d(v)).replace(',', '')}, ${t}`;
  },
  // Value for <input type="datetime-local"> in Malaysia time.
  toLocalInput(v) {
    if (!v) return '';
    const p = Object.fromEntries(fParts.formatToParts(d(v)).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}T${p.hour === '24' ? '00' : p.hour}:${p.minute}`;
  },
  // Parse a datetime-local value entered in Malaysia time into a UTC Date.
  fromLocalInput(s) {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return null;
    const date = new Date(`${s}:00${OFFSET}`);
    return Number.isNaN(date.getTime()) ? null : date;
  },
  // Start (inclusive) and end (exclusive) of the current Monday-to-Sunday week in Malaysia time, as UTC Dates.
  thisWeek() {
    const local = new Date(Date.now() + 8 * 3600e3);
    const dow = (local.getUTCDay() + 6) % 7; // Monday = 0
    const start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - dow) - 8 * 3600e3;
    return [new Date(start), new Date(start + 7 * 864e5)];
  },
};
