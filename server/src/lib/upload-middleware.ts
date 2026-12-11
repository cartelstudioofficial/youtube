import multer from 'multer';
import { config } from '../config.js';

export const submissionUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.uploads.maxPackageBytes,
    files: config.uploads.maxFiles,
    fields: 30,
    fieldSize: 200_000,
    parts: 45,
  },
  fileFilter: (_req, file, cb) => {
    const allowedFields = new Set(['package', 'cover', 'banner', 'screenshots', 'source', 'controller']);
    if (!allowedFields.has(file.fieldname)) {
      cb(new Error(`Unexpected upload field: ${file.fieldname}`));
      return;
    }
    cb(null, true);
  },
});

export const submissionUploadFields = submissionUpload.fields([
  { name: 'package', maxCount: 1 },
  { name: 'cover', maxCount: 1 },
  { name: 'banner', maxCount: 1 },
  { name: 'screenshots', maxCount: 5 },
  { name: 'source', maxCount: 1 },
  { name: 'controller', maxCount: 1 },
]);
