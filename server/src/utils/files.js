import fs from 'fs';

export const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
]);

export const ALLOWED_EXTENSIONS = /\.(pdf|jpe?g|png|webp|txt)$/i;

/**
 * Validate whether an uploaded file is an allowed document type.
 */
export function isAllowedFile(file) {
  return ALLOWED_MIME_TYPES.has(file.mimetype) || ALLOWED_EXTENSIONS.test(file.originalname);
}

/**
 * Safely delete a file from disk if it exists.
 */
export function safeDeleteFile(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (err) {
    console.error(`[Files] Failed to delete ${filePath}:`, err.message);
  }
}
