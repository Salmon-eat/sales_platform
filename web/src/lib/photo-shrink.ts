/** A phone photo is often 4–8 MB; the request needs only a picture the author can read. Made smaller in
 * the browser before it is sent, so three of them stay well under the limits on the way. Browser only. */

import { toBase64 } from "@/lib/cv-file";

const LONG_SIDE = 1600;
const QUALITY = 0.85;

/** The photo as JPEG base64, its long side at most 1600 px; null if the browser cannot read it. */
export async function shrinkPhoto(file: File): Promise<string | null> {
  if (!file.type.startsWith("image/")) return null;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", QUALITY));
    return blob ? toBase64(new Uint8Array(await blob.arrayBuffer())) : null;
  } catch {
    return null;
  }
}
