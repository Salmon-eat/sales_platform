/** The CV a candidate attaches to an application: checked in the browser first, sent with the application
 * itself (api: app.services.cv), so one a vacancy asks for is never lost on the way. */

export const CV_MAX_BYTES = 5 * 1024 * 1024;
const CV_NAME = /\.(pdf|docx?|jpe?g|png)$/i;

/** Why a CV is not taken; the form shows the matching text. */
export type CvProblem = "type" | "size" | "missing";

export function checkCvFile(file: { name: string; size: number }): CvProblem | null {
  if (!CV_NAME.test(file.name)) return "type";
  if (file.size > CV_MAX_BYTES) return "size";
  return null;
}

/** The file as base64, for the JSON of the application. */
export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  // in slices: one String.fromCharCode call over megabytes of arguments overflows the stack
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** The CV problem behind a refused application, if it was the CV: the server read the file differently. */
export function cvProblemOf(status: number, detail: unknown): CvProblem | null {
  if (detail === "cv_file_required") return "missing";
  if (status === 415) return "type";
  if (status === 413) return "size";
  const cvField = Array.isArray(detail) && detail.some((d: { loc?: unknown[] }) => d?.loc?.includes("cv"));
  return cvField ? "type" : null;
}
