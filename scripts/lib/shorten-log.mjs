/** The longest log to keep, in characters. A test call's SIP is usually well under it. */
export const maxLog = 16_000;

/** Cuts the middle out of a log over {@link maxLog}, at line breaks, and says how much is gone. */
export function shortenLog(log) {
  if (log.length <= maxLog) return log;
  // How a call begins matters most, then how it ends.
  const head = Math.floor(maxLog * 0.65);
  const tail = log.length - Math.floor(maxLog * 0.3);
  // A line longer than either part has no break to cut at, so it is cut inside.
  const headBreak = log.lastIndexOf('\n', head);
  const tailBreak = log.indexOf('\n', tail);
  const start = log.slice(0, headBreak === -1 ? head : headBreak);
  const end = log.slice(tailBreak === -1 ? tail : tailBreak + 1);
  const gone = log.split('\n').length - start.split('\n').length - end.split('\n').length;
  const what = gone > 0 ? `${gone} lines` : 'part of a line';
  return `${start}\n\n[… ${what} left out …]\n\n${end}`;
}
