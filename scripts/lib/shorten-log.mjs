/** The longest log to keep, in characters. A test call's SIP is usually well under it. */
export const maxLog = 16_000;

/** Cuts the middle out of a log over {@link maxLog}, at line breaks, and says how much is gone. */
export function shortenLog(log) {
  if (log.length <= maxLog) return log;
  // How a call begins matters most, then how it ends.
  const start = log.slice(0, log.lastIndexOf('\n', maxLog * 0.65));
  const end = log.slice(log.indexOf('\n', log.length - maxLog * 0.3) + 1);
  const gone = log.split('\n').length - start.split('\n').length - end.split('\n').length;
  return `${start}\n\n[… ${gone} lines left out …]\n\n${end}`;
}
