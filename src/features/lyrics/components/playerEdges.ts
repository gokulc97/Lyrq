import type {EdgeInsets} from 'react-native-safe-area-context';
import type {PlayerCutout} from '@/native/android/LyrqNative';

export function playerEdges(
  width: number,
  height: number,
  insets: EdgeInsets,
  camera: PlayerCutout | null,
  gap: {x: number; width: number} | null,
) {
  const landscape = width > height;
  const gutter = landscape ? 16 : 18;
  // Never reuse bounds from the previous orientation or another window size.
  const current = camera && Math.abs(camera.width - width) < 2 &&
    Math.abs(camera.height - height) < 2 ? camera : null;
  // Older immersive windows can report zero system bar insets.
  const sideCamera = landscape && current && current.right < width / 2 &&
    current.left <= current.top ? current : null;
  const topCamera = !landscape && current && current.top < height / 2 ? current : null;
  const left = Math.max(gutter, Math.max(insets.left, sideCamera?.right ?? 0) + 4);
  const right = landscape ? gutter : Math.max(gutter, insets.right + 4);
  const clearance = 8;
  const fitsGap = topCamera && gap && topCamera.bottom <= 52 &&
    topCamera.left >= left + gap.x + clearance &&
    topCamera.right <= left + gap.x + gap.width - clearance;
  const top = fitsGap ? 0 : Math.max(insets.top, topCamera?.bottom ?? 0);
  const bottom = landscape ? Math.max(10, insets.bottom) : 10;

  // Only the outer rows can extend beside a side camera. Keep the album
  // sleeve, timeline and metadata inside the safe region throughout.
  const extend = gutter - left;
  return {
    left, right, top, bottom,
    headerHeight: landscape ? 48 : 58,
    headerMargin: sideCamera && sideCamera.top >= top + 48 + clearance ? extend : 0,
    controlsMargin: sideCamera && sideCamera.bottom <= height - bottom - 58 - clearance ? extend : 0,
  };
}
