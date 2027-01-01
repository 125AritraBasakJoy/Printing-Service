import fs from 'fs';
import path from 'path';
import { put, del } from '@vercel/blob';
import { generateId } from './utils/crypto.js';
import { safeDeleteFile } from './utils/files.js';

function sanitizeFilename(name) {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}

/**
 * Create a dual-mode file storage adapter:
 * - Vercel Blob when blobToken is provided
 * - Local disk (storageDir) otherwise
 */
export function createFileStorage({ storageDir, blobToken = '', blobApi = { put, del } }) {
  const useBlob = Boolean(blobToken);

  if (!useBlob && !fs.existsSync(storageDir)) {
    fs.mkdirSync(storageDir, { recursive: true });
  }

  return {
    useBlob,

    async saveFile(file) {
      const safeName = `${Date.now()}-${generateId('file')}-${sanitizeFilename(file.originalname)}`;
      if (useBlob) {
        const result = await blobApi.put(`printdrop/${safeName}`, file.buffer, {
          access: 'public',
          token: blobToken,
          contentType: file.mimetype,
        });
        return result.url;
      }

      const destPath = path.join(storageDir, safeName);
      fs.writeFileSync(destPath, file.buffer);
      return destPath;
    },

    async fileExists(storagePath) {
      if (storagePath.startsWith('http://') || storagePath.startsWith('https://')) {
        return true;
      }
      return fs.existsSync(storagePath);
    },

    async sendFile(storagePath, res) {
      if (storagePath.startsWith('http://') || storagePath.startsWith('https://')) {
        const upstream = await fetch(storagePath);
        if (!upstream.ok) {
          return res.status(410).json({
            success: false,
            error: 'Document file is no longer available in storage.',
          });
        }
        const buf = Buffer.from(await upstream.arrayBuffer());
        return res.send(buf);
      }

      return fs.createReadStream(storagePath).pipe(res);
    },

    async deleteFiles(documents) {
      const blobUrls = [];
      for (const doc of documents) {
        if (doc.storagePath.startsWith('http://') || doc.storagePath.startsWith('https://')) {
          blobUrls.push(doc.storagePath);
        } else {
          safeDeleteFile(doc.storagePath);
        }
      }
      if (blobUrls.length > 0 && useBlob) {
        await blobApi.del(blobUrls, { token: blobToken });
      }
    },
  };
}
