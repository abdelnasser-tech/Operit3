import type { ComposePickedFile } from "../../../../types/v201/compose-dsl";

export const MAX_AVATAR_BYTES = 256 * 1024 * 1024;

/** Validates picker-supplied bytes before the plugin stores its own avatar file. */
export function readAvatarImport(file: Pick<ComposePickedFile, "contentBase64" | "size">): string {
  if (!Number.isSafeInteger(file.size) || file.size < 0) throw new Error("Invalid avatar image size");
  if (file.size > MAX_AVATAR_BYTES) throw new Error("Avatar image cannot exceed 256 MB");
  const b = file.contentBase64;
  if (typeof b !== "string") throw new Error("Picker did not return avatar image content");
  const padding = b.endsWith("==") ? 2 : b.endsWith("=") ? 1 : 0;
  if (b.length % 4 !== 0 || b.length / 4 * 3 - padding !== file.size
    || !/^[A-Za-z0-9+/]*={0,2}$/.test(b)) throw new Error("Avatar image content is incomplete");
  if (!(b.startsWith("iVBOR") || b.startsWith("/9j/") || b.startsWith("R0lGOD")
    || b.startsWith("UklGR") || b.startsWith("Qk"))) {
    throw new Error("Please select a PNG, JPEG, GIF, WebP, or BMP image");
  }
  return b;
}
