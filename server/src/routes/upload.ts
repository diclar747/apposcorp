import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { authenticate } from '../middleware/auth.js';

const router = Router();

// Configure storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadsDir = process.env.NODE_ENV === 'production'
      ? path.join(os.tmpdir(), 'uploads')
      : path.join(process.cwd(), 'server', 'uploads');
    
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    // Sanitize filename to avoid weird characters
    const originalName = file.originalname.replace(/[^a-zA-Z0-9.]/g, '_');
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + '-' + originalName);
  }
});

// Solo imágenes y PDF: un .html subido se abriría dentro de oscorp.com.py y podría robar la sesión de quien lo abra
const ALLOWED: Record<string, RegExp> = {
  'image/jpeg': /\.jpe?g$/i,
  'image/png': /\.png$/i,
  'image/webp': /\.webp$/i,
  'image/gif': /\.gif$/i,
  'image/heic': /\.heic$/i,
  'image/heif': /\.heif$/i,
  'application/pdf': /\.pdf$/i,
};

const upload = multer({ 
  storage,
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB
  fileFilter: (_req, file, cb) => cb(null, !!ALLOWED[file.mimetype]?.test(file.originalname)),
});

// @ts-ignore - Multer adds file to request
router.post('/', authenticate, upload.single('file'), (req: any, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Subí una imagen (JPG, PNG, WebP, GIF, HEIC) o un PDF' });
    }

    const fileUrl = `/api/uploads/${req.file.filename}`;
    res.json({ 
      url: fileUrl,
      filename: req.file.filename,
      size: req.file.size,
      mimetype: req.file.mimetype
    });
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({ error: 'Error al procesar la subida' });
  }
});

export default router;
