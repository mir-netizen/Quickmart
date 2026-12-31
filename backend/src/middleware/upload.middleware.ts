import multer from 'multer';
import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../shared/errors/index.js';
import { features } from '../config/env.js';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

/** Single file in field "file", kept in memory (never written anywhere until validated). */
const parser = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 10 } }).single('file');

export function singleFile(req: Request, res: Response, next: NextFunction): void {
  if (!features.uploads) return next(new AppError('FORBIDDEN', 'File uploads are not available in this pilot.', { feature: 'uploads' }));
  parser(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      next(new AppError('VALIDATION_ERROR', err.code === 'LIMIT_FILE_SIZE' ? 'File is larger than 5 MB' : 'Invalid upload'));
      return;
    }
    if (err) return next(err);
    if (!req.file) return next(new AppError('VALIDATION_ERROR', 'Attach a file in the "file" field'));
    next();
  });
}

export type DetectedType = { mime: 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf'; ext: string };

/**
 * Identify a file by its first bytes ("magic numbers"). The browser-supplied name and MIME type are ignored,
 * so a renamed executable or HTML file can never be stored as an image or PDF.
 */
export function detectFileType(buf: Buffer): DetectedType | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', ext: 'png' };
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  if (buf.length >= 5 && buf.toString('ascii', 0, 5) === '%PDF-') return { mime: 'application/pdf', ext: 'pdf' };
  return null;
}

export function requireFileType(buf: Buffer, allowed: DetectedType['mime'][]): DetectedType {
  const type = detectFileType(buf);
  if (!type || !allowed.includes(type.mime)) {
    const names = allowed.map((m) => m.split('/')[1].toUpperCase().replace('JPEG', 'JPG')).join(', ');
    throw new AppError('VALIDATION_ERROR', `Unsupported file. Upload a ${names} file`);
  }
  return type;
}

/** Send a stored file with safe headers. */
export function sendFile(res: Response, data: Buffer, contentType: string, filename: string, opts: { cacheable?: boolean; crossOrigin?: boolean } = {}): void {
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Length', String(data.length));
  res.setHeader('Content-Disposition', `inline; filename="${filename.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 100)}"`);
  res.setHeader('Cache-Control', opts.cacheable ? 'private, max-age=300' : 'private, no-store');
  // Public images are shown by the web app on another origin; everything else stays same-origin only.
  if (opts.crossOrigin) res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
  res.end(data);
}
