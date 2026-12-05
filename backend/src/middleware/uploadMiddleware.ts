import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { AppError } from '../utils/appError.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const LIVENESS_FILES_COUNT = 3;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: LIVENESS_FILES_COUNT,
  },
});

function detectImageMimeByMagicBytes(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

export function uploadSingleFaceImage(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  upload.single('image')(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(
          AppError.badRequest(
            'Ukuran gambar terlalu besar. Maksimal 5 MB.',
            'IMAGE_TOO_LARGE',
          ),
        );
        return;
      }
      next(
        AppError.badRequest(
          'Unggahan gambar tidak valid.',
          'INVALID_UPLOAD',
        ),
      );
      return;
    }

    if (err) {
      next(err);
      return;
    }

    if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
      next(
        AppError.badRequest(
          'Gambar wajah wajib dikirimkan.',
          'IMAGE_REQUIRED',
        ),
      );
      return;
    }

    const detectedMime = detectImageMimeByMagicBytes(req.file.buffer);
    if (!detectedMime) {
      next(
        AppError.badRequest(
          'Format gambar tidak didukung. Gunakan gambar JPEG, PNG, atau WebP.',
          'UNSUPPORTED_IMAGE_FORMAT',
        ),
      );
      return;
    }

    req.file.mimetype = detectedMime;
    next();
  });
}

export function uploadLivenessFaceImages(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  upload.array('images', LIVENESS_FILES_COUNT)(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(
          AppError.badRequest(
            'Ukuran salah satu gambar terlalu besar. Maksimal 5 MB.',
            'IMAGE_TOO_LARGE',
          ),
        );
        return;
      }
      next(
        AppError.badRequest(
          'Unggahan rangkaian gambar wajah tidak valid.',
          'INVALID_UPLOAD',
        ),
      );
      return;
    }

    if (err) {
      next(err);
      return;
    }

    const files = Array.isArray(req.files) ? req.files : [];
    if (files.length !== LIVENESS_FILES_COUNT) {
      next(
        AppError.badRequest(
          `Diperlukan ${LIVENESS_FILES_COUNT} foto wajah untuk pemeriksaan keaslian wajah.`,
          'LIVENESS_FRAMES_INCOMPLETE',
        ),
      );
      return;
    }

    for (const file of files) {
      if (!file.buffer || file.buffer.length === 0) {
        next(
          AppError.badRequest(
            'Salah satu gambar wajah kosong atau rusak.',
            'IMAGE_REQUIRED',
          ),
        );
        return;
      }

      const detectedMime = detectImageMimeByMagicBytes(file.buffer);
      if (!detectedMime) {
        next(
          AppError.badRequest(
            'Format gambar tidak didukung. Gunakan gambar JPEG, PNG, atau WebP.',
            'UNSUPPORTED_IMAGE_FORMAT',
          ),
        );
        return;
      }

      file.mimetype = detectedMime;
    }

    next();
  });
}
