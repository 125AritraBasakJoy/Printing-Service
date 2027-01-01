import express from 'express';
import multer from 'multer';
import { generateAccessKey, generateId } from '../utils/crypto.js';
import { isAllowedFile } from '../utils/files.js';

function serializeBundleForOwner(bundle) {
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
      createdAt: doc.createdAt,
    })),
  };
}

/**
 * Create customer-scoped bundle & document upload routes.
 */
export function createBundleRoutes({ repo, storage, maxFileSizeMb = 50, requireAuth }) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxFileSizeMb * 1024 * 1024, files: 20 },
    fileFilter: (req, file, cb) => {
      if (isAllowedFile(file)) {
        cb(null, true);
      } else {
        const err = new Error('Unsupported file type. Allowed: PDF, PNG, JPG, WEBP, TXT.');
        err.status = 400;
        cb(err);
      }
    },
  });

  const router = express.Router();
  router.use(requireAuth);

  router.post('/', upload.array('files', 20), async (req, res) => {
    const files = req.files;
    if (files.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Please attach at least one document.',
      });
    }

    const uploadType = req.body?.uploadType === 'bundle' ? 'bundle' : 'single';
    if (uploadType === 'single' && files.length > 1) {
      return res.status(400).json({
        success: false,
        error: 'Single upload mode accepts only 1 file. Switch to Bundle mode for multiple files.',
      });
    }

    let accessKey = generateAccessKey();
    while (await repo.getBundleByKey(accessKey)) {
      accessKey = generateAccessKey();
    }

    const now = new Date();
    const parsedHours = parseInt(req.body.expirationHours, 10);
    const expirationHours =
      Number.isFinite(parsedHours) && parsedHours > 0 ? Math.min(parsedHours, 168) : 24;
    const expiresAt = new Date(now.getTime() + expirationHours * 3600 * 1000).toISOString();
    const createdAt = now.toISOString();

    const defaultTitle =
      uploadType === 'single'
        ? files[0].originalname
        : `Document Bundle (${files.length} files)`;
    const title = (req.body?.title || '').trim() || defaultTitle;

    const allowDownload = req.body?.allowDownload !== 'false' && req.body?.allowDownload !== false;
    const autoDeleteAfterPrint =
      req.body?.autoDeleteAfterPrint === 'true' || req.body?.autoDeleteAfterPrint === true;

    const bundleId = generateId('bnd');
    const docsData = [];
    for (const file of files) {
      const storagePath = await storage.saveFile(file);
      docsData.push({
        id: generateId('doc'),
        originalName: file.originalname,
        mimeType: file.mimetype,
        fileSize: file.size,
        storagePath,
        createdAt,
      });
    }

    const created = await repo.createBundleWithDocuments(
      {
        id: bundleId,
        userId: req.user.id,
        accessKey,
        title,
        uploadType,
        allowDownload,
        autoDeleteAfterPrint,
        expiresAt,
        createdAt,
      },
      docsData
    );

    return res.status(201).json({
      success: true,
      accessKey: created.accessKey,
      bundle: serializeBundleForOwner(created),
    });
  });

  router.get('/', async (req, res, next) => {
    try {
      const bundles = (await repo.getBundlesByUser(req.user.id)).map(serializeBundleForOwner);
      return res.json({ success: true, bundles });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/:id/files/:fileId', async (req, res) => {
    const bundle = await repo.getBundleByIdForUser(req.params.id, req.user.id);
    if (!bundle) {
      return res.status(404).json({ success: false, error: 'Bundle not found.' });
    }

    const doc = bundle.documents.find((d) => d.id === req.params.fileId);
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Document not found.' });
    }

    if (bundle.status === 'wiped' || !(await storage.fileExists(doc.storagePath))) {
      return res.status(410).json({
        success: false,
        error: 'Document has been wiped from storage.',
      });
    }

    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${doc.originalName}"`);
    res.setHeader('Cache-Control', 'no-store, private');
    return storage.sendFile(doc.storagePath, res);
  });

  router.patch('/:id', async (req, res) => {
    const { allowDownload, autoDeleteAfterPrint } = req.body;
    const updated = await repo.updateBundleSettings(req.params.id, req.user.id, {
      allowDownload,
      autoDeleteAfterPrint,
    });

    if (!updated) {
      return res.status(404).json({ success: false, error: 'Bundle not found.' });
    }

    return res.json({ success: true, bundle: serializeBundleForOwner(updated) });
  });

  router.delete('/:id', async (req, res) => {
    const existing = await repo.getBundleByIdForUser(req.params.id, req.user.id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Bundle not found.' });
    }

    const docs = await repo.deleteBundle(existing.id);
    await storage.deleteFiles(docs);
    return res.json({ success: true, message: 'Bundle and files permanently deleted.' });
  });

  return router;
}
