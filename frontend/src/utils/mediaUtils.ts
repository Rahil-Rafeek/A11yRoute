/** Shared offscreen-canvas JPEG conversion utilities for camera frames and scenario presets. */

export function dataUrlToJpegFile(dataUrl: string, filename: string): File {
  const parts = dataUrl.split(",");
  const byteString = atob(parts[1] || "");
  const buf = new Uint8Array(byteString.length);
  for (let i = 0; i < byteString.length; i++) {
    buf[i] = byteString.charCodeAt(i);
  }
  return new File([buf], filename, { type: "image/jpeg" });
}

export async function renderBlobToJpegFile(
  blob: Blob,
  filename: string,
  targetWidth = 640,
  targetHeight = 480,
  quality = 0.9
): Promise<File> {
  const tempUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error(`Failed to decode image asset '${filename}'.`));
      el.src = tempUrl;
    });

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("2D canvas context unavailable for JPEG encoding.");
    }
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const jpegBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (out) =>
          out
            ? resolve(out)
            : reject(new Error("Canvas failed to export valid JPEG payload.")),
        "image/jpeg",
        quality
      );
    });

    const jpegName = filename.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([jpegBlob], jpegName, { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(tempUrl);
  }
}

export async function fetchSampleAsJpegFile(
  url: string,
  filename: string
): Promise<File> {
  const resp = await fetch(url, { cache: "no-store" });
  if (!resp.ok) {
    throw new Error(`Sample asset '${url}' returned HTTP ${resp.status}.`);
  }
  const blob = await resp.blob();
  if (!blob || blob.size === 0) {
    throw new Error(`Sample asset '${url}' is empty.`);
  }
  return renderBlobToJpegFile(blob, filename, 640, 480, 0.9);
}
