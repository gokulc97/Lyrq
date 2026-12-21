export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0:00';
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
}

export function formatClockTime(date: Date, showSeconds: boolean, use24Hour: boolean): string {
  let hours = date.getHours();
  if (!use24Hour) {
    hours = hours % 12 || 12;
  }
  const hStr = hours < 10 ? `0${hours}` : `${hours}`;
  const m = date.getMinutes();
  const mStr = m < 10 ? `0${m}` : `${m}`;
  if (!showSeconds) return `${hStr}:${mStr}`;
  const s = date.getSeconds();
  const sStr = s < 10 ? `0${s}` : `${s}`;
  return `${hStr}:${mStr}:${sStr}`;
}
