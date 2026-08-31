const KEY = 'wallet.ui.profile-photo.v1';
export type LocalProfilePhoto = { kind: 'custom'; dataUrl: string } | { kind: 'removed' } | null;

export function loadLocalProfilePhoto(): LocalProfilePhoto {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Exclude<LocalProfilePhoto, null>>;
    if (parsed.kind === 'removed') return { kind: 'removed' };
    if (parsed.kind === 'custom' && typeof parsed.dataUrl === 'string' && /^data:image\/(webp|jpeg|png);base64,/i.test(parsed.dataUrl) && parsed.dataUrl.length < 1_500_000) return { kind: 'custom', dataUrl: parsed.dataUrl };
  } catch {}
  return null;
}

export const PROFILE_PHOTO_EVENT = 'wallet:profile-photo-change';
export function saveLocalProfilePhoto(value: Exclude<LocalProfilePhoto, null>): void { localStorage.setItem(KEY, JSON.stringify(value)); window.dispatchEvent(new CustomEvent(PROFILE_PHOTO_EVENT)); }
export function clearLocalProfilePhotoPreference(): void { localStorage.removeItem(KEY); window.dispatchEvent(new CustomEvent(PROFILE_PHOTO_EVENT)); }

function canvasDataUrl(source: CanvasImageSource, width: number, height: number): string {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Image processing is unavailable.');
  const scale = Math.max(size / width, size / height);
  const drawWidth = width * scale; const drawHeight = height * scale;
  const dx = (size - drawWidth) / 2; const dy = (size - drawHeight) / 2;
  context.fillStyle = '#111'; context.fillRect(0, 0, size, size);
  context.drawImage(source, dx, dy, drawWidth, drawHeight);
  const webp = canvas.toDataURL('image/webp', 0.86);
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.88);
}

export function captureVideoFrame(video: HTMLVideoElement): string {
  if (!video.videoWidth || !video.videoHeight) throw new Error('Camera preview is not ready.');
  return canvasDataUrl(video, video.videoWidth, video.videoHeight);
}

export async function processProfilePhotoFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.');
  if (file.size > 20 * 1024 * 1024) throw new Error('The selected image is too large.');
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const candidate = new Image();
      candidate.onload = () => resolve(candidate); candidate.onerror = () => reject(new Error('The selected image could not be decoded.')); candidate.src = url;
    });
    return canvasDataUrl(image, image.naturalWidth, image.naturalHeight);
  } finally { URL.revokeObjectURL(url); }
}
