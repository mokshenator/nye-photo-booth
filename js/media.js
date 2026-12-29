// Opens a picture or GIF chosen by a guest or the host, ready to use as a background.
import { isGif, openGif } from './gif.js';

const MAX_GIF = 40e6, SIDE = 2560;

// Returns { image, width, height, moving, step(ms), close() }
export async function openMedia(bytes) {
  const b = new Uint8Array(bytes);
  if (isGif(b) && b.length <= MAX_GIF) {
    try { const gif = openGif(b); if (gif.moving) return gif; gif.close(); } catch (e) { console.info('using the GIF as a still picture:', e.message); }
  }
  const url = URL.createObjectURL(new Blob([bytes]));
  try {
    const img = new Image(); img.src = url; await img.decode();
    const k = Math.min(1, SIDE / Math.max(img.naturalWidth, img.naturalHeight)), image = document.createElement('canvas');
    image.width = Math.max(1, Math.round(img.naturalWidth * k)); image.height = Math.max(1, Math.round(img.naturalHeight * k));
    image.getContext('2d').drawImage(img, 0, 0, image.width, image.height);
    return { image, width: image.width, height: image.height, moving: false, step() {}, close() { image.width = image.height = 0; } };
  } finally { URL.revokeObjectURL(url); }
}
