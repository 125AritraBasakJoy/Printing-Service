import express from 'express';

function serializeBundleForStore(bundle) {
  return {
    id: bundle.id,
    accessKey: bundle.accessKey,
    title: bundle.title,
    uploadType: bundle.uploadType,
    allowDownload: bundle.allowDownload,
    autoDeleteAfterPrint: bundle.autoDeleteAfterPrint,
    status: bundle.status,
    expiresAt: bundle.expiresAt,
    createdAt: bundle.createdAt,
    documents: bundle.documents.map((doc) => ({
      id: doc.id,
      originalName: doc.originalName,
      mimeType: doc.mimeType,
      fileSize: doc.fileSize,
    })),
  };
}

async function resolveActiveBundle(repo, storage, key) {
  const bundle = await repo.getBundleByKey(key);
  if (!bundle) {
    return { errorStatus: 404, error: 'No documents found for this key.' };
  }

  if (new Date(bundle.expiresAt).getTime() < Date.now()) {
    const docs = await repo.deleteBundle(bundle.id);
    await storage.deleteFiles(docs);
    return { errorStatus: 404, error: 'This key has expired and its documents were purged.' };
  }

  if (bundle.status === 'wiped') {
    return {
      errorStatus: 410,
      error: 'These documents were printed and auto-wiped per the owner privacy setting.',
    };
  }

  return { bundle };
}

/**
 * Create public key-gated /store routes for shopkeepers.
 */
export function createStoreRoutes({ repo, storage }) {
  const router = express.Router();

  router.get('/:key', async (req, res) => {
    const { bundle, errorStatus, error } = await resolveActiveBundle(
      repo,
      storage,
      req.params.key
    );
    if (error) {
      return res.status(errorStatus).json({ success: false, error });
    }

    return res.json({
      success: true,
      bundle: serializeBundleForStore(bundle),
    });
  });

  router.get('/:key/files/:fileId', async (req, res) => {
    const { bundle, errorStatus, error } = await resolveActiveBundle(
      repo,
      storage,
      req.params.key
    );
    if (error) {
      return res.status(errorStatus).json({ success: false, error });
    }

    const doc = bundle.documents.find((d) => d.id === req.params.fileId);
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Document not found in this bundle.' });
    }

    const isDownload = req.query.download === '1' || req.query.download === 'true';
    if (isDownload && !bundle.allowDownload) {
      return res.status(403).json({
        success: false,
        error: 'Downloading is disabled by the document owner.',
      });
    }

    if (!(await storage.fileExists(doc.storagePath))) {
      return res.status(410).json({
        success: false,
        error: 'Document file is no longer available on disk.',
      });
    }

    const disposition = isDownload ? 'attachment' : 'inline';
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `${disposition}; filename="${doc.originalName}"`);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    return storage.sendFile(doc.storagePath, res);
  });

  router.post('/:key/printed', async (req, res) => {
    const { bundle, errorStatus, error } = await resolveActiveBundle(
      repo,
      storage,
      req.params.key
    );
    if (error) {
      return res.status(errorStatus).json({ success: false, error });
    }

    const shouldWipe = bundle.autoDeleteAfterPrint;
    if (shouldWipe) {
      await storage.deleteFiles(bundle.documents);
    }

    const updated = await repo.markBundlePrinted(bundle.id, shouldWipe);
    return res.json({
      success: true,
      wiped: shouldWipe,
      bundle: serializeBundleForStore(updated),
    });
  });

  return router;
}
