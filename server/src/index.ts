import dotenv from 'dotenv';
dotenv.config();
import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import os from 'os';

// Import routes
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import productRoutes from './routes/products.js';
import orderRoutes from './routes/orders.js';
import walletRoutes from './routes/wallet.js';
import creditRoutes from './routes/credits.js';
import notificationRoutes from './routes/notifications.js';
import financeRoutes from './routes/finances.js';
import financeAccountRoutes from './routes/financeAccounts.js';
import academyAdminRoutes from './routes/academyAdmin.js';
import academyStaffRoutes from './routes/academyStaff.js';
import academyRoutes from './routes/academy.js';
import academyLiveRoutes from './routes/academyLive.js';
import academyChatRoutes from './routes/academyChat.js';
import academyLibraryRoutes from './routes/academyLibrary.js';
import academySessionsRoutes from './routes/academySessions.js';
import settingsRoutes from './routes/settings.js';
import supplierRoutes from './routes/suppliers.js';
import customerRoutes from './routes/customers.js';
import purchaseRoutes from './routes/purchases.js';
import courseRoutes from './routes/courses.js';
import pushRoutes from './routes/push.js';
import storeRoutes from './routes/stores.js';
import sellerManagementRoutes from './routes/seller-management.js';
import sellerSubscriptionRoutes from './routes/seller-subscriptions.js';
import reportRoutes from './routes/reports.js';
import ingenioRoutes from './routes/ingenio.js';
import uploadRoutes from './routes/upload.js';
import planRoutes from './routes/plans.js';
import reviewRoutes from './routes/reviews.js';
import affiliateRoutes from './routes/affiliates.js';
import mediaRoutes from './routes/media.js';
import { ensureAffiliateSettings, startAffiliateScheduler } from './services/affiliateService.js';
import { startAuctionScheduler } from './services/auctionService.js';
import auctionRoutes from './routes/auctions.js';
import favoriteRoutes from './routes/favorites.js';
import commentRoutes from './routes/comments.js';
import { startOfferScheduler } from './services/offerService.js';
import { backfillProductSlugs, backfillStoreSlugs } from './utils/slug.js';
import { renderSharePreview } from './services/sharePreview.js';
import { ensureSchema } from './utils/ensureSchema.js';
import { ensureCreditSetting } from './services/creditService.js';
import { ensureTrialSetting, startTrialScheduler } from './services/trialService.js';
import { ensureAcademySettings, ensureClassroomCodes, startAcademyScheduler } from './services/academyService.js';
import { startSessionScheduler } from './services/liveService.js';
import { initRealtime } from './services/realtime.js';
import http from 'http';
import { externalizeBodyImages, migrateInlineImages } from './services/mediaStore.js';
import { prisma } from './utils/prisma.js';
import webpush from 'web-push';
import { checkMaintenanceMode } from './middleware/maintenance.js';
import { assertJwtConfigured } from './utils/jwt.js';

// Configure Web Push if keys are present
if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
  const publicKey = process.env.VAPID_PUBLIC_KEY.trim().replace(/['"]+/g, '');
  const privateKey = process.env.VAPID_PRIVATE_KEY.trim().replace(/['"]+/g, '');
  
  webpush.setVapidDetails(
    `mailto:${process.env.VAPID_EMAIL || 'admin@oscorp.com'}`,
    publicKey,
    privateKey
  );
  console.log('🔔 Web Push configurado correctamente');
  console.log('🗝️ VAPID Public Key (start):', publicKey.substring(0, 10) + '...');
}

// Falla al arrancar (y no en el primer login) si falta JWT_SECRET en producción
assertJwtConfigured();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  process.env.FRONTEND_URL,
  'https://oscorp.com.py',
  'https://www.oscorp.com.py',
].filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    callback(null, true); // permitir todo en producción interna
  },
  credentials: true,
}));

app.use(express.json({ limit: '5mb' }));

// Red de seguridad: estos campos nunca salen por la API, aunque una consulta traiga al usuario o la billetera enteros
const SECRET_FIELDS = new Set(['password', 'transactionPin', 'resetToken', 'resetTokenExpires', 'verificationToken', 'verificationTokenExpires', 'googleId']);
app.set('json replacer', (key: string, value: unknown) => (SECRET_FIELDS.has(key) ? undefined : value));

// Serve uploaded files statically (local dev only, Vercel uses /tmp)
const uploadsDir = process.env.NODE_ENV === 'production'
  ? path.join(os.tmpdir(), 'uploads')
  : path.join(process.cwd(), 'server', 'uploads');
// Los documentos de créditos son personales: nunca públicos (se sirven por /api/credits/documents/file/:nombre)
app.use('/api/uploads/documents', (_req, res) => { res.status(404).json({ error: 'Not found' }); });
// Un archivo subido nunca se ejecuta como página del sitio: solo imágenes y PDF se muestran, el resto se descarga
app.use('/api/uploads', express.static(uploadsDir, {
  setHeaders: (res, filePath) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!/\.(jpe?g|png|webp|gif|heic|heif|pdf)$/i.test(filePath)) res.setHeader('Content-Disposition', 'attachment');
  },
}));

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Database check: solo confirma conectividad, sin exponer datos de usuarios
app.get('/api/health/db', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok' });
  } catch (error: any) {
    res.status(500).json({ status: 'error' });
  }
});

// Maintenance mode check
app.use(checkMaintenanceMode);

// API Routes
import campaignRoutes from './routes/campaigns.js';

app.use('/api/auth', authRoutes);
// Productos, tiendas y avatares: las imágenes base64 se guardan en media_files y el campo queda con la URL
app.use('/api/users', externalizeBodyImages, userRoutes);
app.use('/api/products', externalizeBodyImages, productRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/credits', creditRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/campaigns', campaignRoutes);
app.use('/api/finances', financeRoutes);
app.use('/api/finance-accounts', financeAccountRoutes);
// Academia Digital (Ingenio Millonario): admin, capacitadores y alumnos. Portadas de aulas → media_files
app.use('/api/academy/admin', externalizeBodyImages, academyAdminRoutes);
app.use('/api/academy/staff', academyStaffRoutes);
app.use('/api/academy/live', academyLiveRoutes);
app.use('/api/academy/chat', academyChatRoutes);
app.use('/api/academy/library', academyLibraryRoutes);
app.use('/api/academy/sessions', academySessionsRoutes);
app.use('/api/academy', academyRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/suppliers', supplierRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/purchases', purchaseRoutes);
// Cursos: la portada (base64) se guarda en media_files y el campo queda con la URL
app.use('/api/courses', externalizeBodyImages, courseRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/plans', planRoutes);
app.use('/api/stores', storeRoutes);
app.use('/api/seller-management', sellerManagementRoutes);
app.use('/api/seller-subscriptions', sellerSubscriptionRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/ingenio', ingenioRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/affiliates', affiliateRoutes);
app.use('/api/auctions', auctionRoutes);
app.use('/api/favorites', favoriteRoutes);
app.use('/api/comments', commentRoutes);
app.use('/api/media', mediaRoutes);

// Setup endpoint - crea usuarios de prueba. Solo en desarrollo y con ENABLE_DEV_SETUP=true:
// resetea contraseñas a '123456', así que nunca debe quedar expuesto en producción.
app.get('/api/setup', async (req, res) => {
  if (process.env.NODE_ENV === 'production' || process.env.ENABLE_DEV_SETUP !== 'true') {
    return res.status(404).json({ error: 'Not found' });
  }
  try {
    const bcrypt = await import('bcryptjs');
    const hashedPassword = await bcrypt.hash('123456', 10);

    const results = [];

    // 1. Criar/Atualizar Admin
    const admin = await prisma.user.upsert({
      where: { email: 'admin@oscorp.com' },
      update: { password: hashedPassword },
      create: {
        email: 'admin@oscorp.com',
        password: hashedPassword,
        firstName: 'Administrador',
        lastName: 'Oscorp',
        phone: '+1 234 567 8900',
        address: '123 Admin Street',
        city: 'New York',
        avatar: null,
        roles: ['superadmin'],
        isActive: true,
        ingenioAccess: true,
        wallet: { create: { balance: 10000, currency: 'USD' } }
      },
      include: { wallet: true }
    });

    // Criar cartão virtual para admin se não existir
    const adminCard = await prisma.virtualCard.upsert({
      where: { userId: admin.id },
      update: {},
      create: {
        userId: admin.id,
        walletId: admin.wallet!.id,
        cardNumber: 'OSC000001',
        qrData: JSON.stringify({ userId: admin.id, cardNumber: 'OSC000001' }),
        design: 'gradient_dark',
      }
    });
    results.push({ email: admin.email, roles: admin.roles, status: 'ok' });

    // 2. Criar Seller 1
    const seller1 = await prisma.user.upsert({
      where: { email: 'seller1@oscorp.com' },
      update: { password: hashedPassword },
      create: {
        email: 'seller1@oscorp.com',
        password: hashedPassword,
        firstName: 'Carlos',
        lastName: 'Vendedor',
        phone: '+1 234 567 8901',
        address: '456 Seller Ave',
        city: 'Los Angeles',
        avatar: null,
        roles: ['seller'],
        isActive: true,
        wallet: { create: { balance: 2500, currency: 'USD', totalIn: 5000, totalOut: 2500 } }
      },
      include: { wallet: true }
    });

    await prisma.virtualCard.upsert({
      where: { userId: seller1.id },
      update: {},
      create: {
        userId: seller1.id,
        walletId: seller1.wallet!.id,
        cardNumber: 'OSC000002',
        qrData: JSON.stringify({ userId: seller1.id, cardNumber: 'OSC000002' }),
        design: 'gradient_blue',
      }
    });

    await prisma.sellerProfile.upsert({
      where: { userId: seller1.id },
      update: {},
      create: {
        userId: seller1.id,
        storeName: 'Tech Store Pro',
        storeSlug: 'tech-store-pro',
        description: 'A melhor loja de tecnologia da região.',
        address: '456 Seller Ave, Los Angeles',
        phone: '+1 234 567 8901',
        email: 'seller1@oscorp.com',
        whatsappNumber: '+12345678901',
        isVerified: true,
        planActive: true,
        commissionRate: 5,
        totalSales: 150,
        totalRevenue: 15000,
        rating: 4.8,
        reviewCount: 45,
      }
    });
    results.push({ email: seller1.email, roles: seller1.roles, status: 'ok' });

    // 3. Criar Seller 2
    const seller2 = await prisma.user.upsert({
      where: { email: 'seller2@oscorp.com' },
      update: { password: hashedPassword },
      create: {
        email: 'seller2@oscorp.com',
        password: hashedPassword,
        firstName: 'Maria',
        lastName: 'Loja',
        phone: '+1 234 567 8902',
        address: '789 Market St',
        city: 'Miami',
        avatar: null,
        roles: ['seller'],
        isActive: true,
        wallet: { create: { balance: 1800, currency: 'USD', totalIn: 3500, totalOut: 1700 } }
      },
      include: { wallet: true }
    });

    await prisma.virtualCard.upsert({
      where: { userId: seller2.id },
      update: {},
      create: {
        userId: seller2.id,
        walletId: seller2.wallet!.id,
        cardNumber: 'OSC000003',
        qrData: JSON.stringify({ userId: seller2.id, cardNumber: 'OSC000003' }),
        design: 'gradient_purple',
      }
    });

    await prisma.sellerProfile.upsert({
      where: { userId: seller2.id },
      update: {},
      create: {
        userId: seller2.id,
        storeName: 'Fashion Trends',
        storeSlug: 'fashion-trends',
        description: 'Moda e estilo para todas as ocasiões.',
        address: '789 Market St, Miami',
        phone: '+1 234 567 8902',
        email: 'seller2@oscorp.com',
        whatsappNumber: '+12345678902',
        isVerified: true,
        planActive: true,
        commissionRate: 5,
        totalSales: 89,
        totalRevenue: 8900,
        rating: 4.5,
        reviewCount: 28,
      }
    });
    results.push({ email: seller2.email, roles: seller2.roles, status: 'ok' });

    // 4. Criar Client 1
    const client1 = await prisma.user.upsert({
      where: { email: 'client1@oscorp.com' },
      update: { password: hashedPassword },
      create: {
        email: 'client1@oscorp.com',
        password: hashedPassword,
        firstName: 'João',
        lastName: 'Silva',
        phone: '+1 234 567 8903',
        address: '321 Client Blvd',
        city: 'Chicago',
        avatar: null,
        roles: ['client'],
        isActive: true,
        ingenioAccess: true,
        wallet: { create: { balance: 500, currency: 'USD', totalIn: 2000, totalOut: 1500 } }
      },
      include: { wallet: true }
    });

    await prisma.virtualCard.upsert({
      where: { userId: client1.id },
      update: {},
      create: {
        userId: client1.id,
        walletId: client1.wallet!.id,
        cardNumber: 'OSC000004',
        qrData: JSON.stringify({ userId: client1.id, cardNumber: 'OSC000004' }),
        design: 'gradient_blue',
      }
    });
    results.push({ email: client1.email, roles: client1.roles, status: 'ok' });

    // 5. Criar Client 2
    const client2 = await prisma.user.upsert({
      where: { email: 'client2@oscorp.com' },
      update: { password: hashedPassword },
      create: {
        email: 'client2@oscorp.com',
        password: hashedPassword,
        firstName: 'Ana',
        lastName: 'Souza',
        phone: '+1 234 567 8904',
        address: '654 User Lane',
        city: 'Boston',
        avatar: null,
        roles: ['client'],
        isActive: true,
        wallet: { create: { balance: 150, currency: 'USD', totalIn: 800, totalOut: 650 } }
      },
      include: { wallet: true }
    });

    await prisma.virtualCard.upsert({
      where: { userId: client2.id },
      update: {},
      create: {
        userId: client2.id,
        walletId: client2.wallet!.id,
        cardNumber: 'OSC000005',
        qrData: JSON.stringify({ userId: client2.id, cardNumber: 'OSC000005' }),
        design: 'gradient_purple',
      }
    });
    results.push({ email: client2.email, roles: client2.roles, status: 'ok' });

    res.json({
      message: 'Todos os usuários criados/atualizados com sucesso!',
      users: results,
      credentials: {
        admin: { email: 'admin@oscorp.com', password: '123456' },
        seller1: { email: 'seller1@oscorp.com', password: '123456' },
        seller2: { email: 'seller2@oscorp.com', password: '123456' },
        client1: { email: 'client1@oscorp.com', password: '123456' },
        client2: { email: 'client2@oscorp.com', password: '123456' },
      }
    });
  } catch (error: any) {
    console.error('Setup error:', error);
    res.status(500).json({ error: error.message, stack: error.stack });
  }
});

// Error handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Algo salió mal!' });
});

// Servir frontend compilado (Vite build → /dist) en producción
// En desarrollo, Vite corre por separado en otro puerto.
const distPath = path.join(process.cwd(), 'dist');
if (process.env.NODE_ENV === 'production') {
  if (fs.existsSync(distPath)) {
    // Caché: los archivos de /assets llevan un hash en el nombre (cambian en cada build), así que el navegador y
    // Cloudflare los guardan un año. Imágenes e íconos, una semana. HTML, service worker y manifest, siempre frescos.
    app.use(express.static(distPath, {
      index: false,
      setHeaders: (res, filePath) => {
        const rel = filePath.slice(distPath.length).replace(/\\/g, '/');
        if (rel.startsWith('/assets/')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        else if (/\.(html|webmanifest)$|\/sw\.js$|\/manifest\.json$/.test(rel)) res.setHeader('Cache-Control', 'no-cache');
        else if (/\.(png|jpe?g|webp|gif|svg|ico|woff2?|pdf)$/.test(rel)) res.setHeader('Cache-Control', 'public, max-age=604800');
      },
    }));
    const indexHtml = fs.readFileSync(path.join(distPath, 'index.html'), 'utf8');
    // Vista previa al compartir en WhatsApp/Facebook
    app.get(['/producto/:slug', '/tienda/:slug'], async (req: express.Request, res: express.Response, next: express.NextFunction) => {
      const html = await renderSharePreview(req, indexHtml);
      if (!html) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.type('html').send(html);
    });
    app.use((req: express.Request, res: express.Response) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/health')) return res.status(404).json({ error: 'Not found' });
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
    console.log(`🌐 Sirviendo frontend estático desde: ${distPath}`);
  } else {
    console.warn(`⚠️  No se encontró /dist — el frontend no está compilado.`);
  }
}

// Servidor HTTP propio para compartirlo con el tiempo real (chat del aula)
const httpServer = http.createServer(app);
initRealtime(httpServer);

// Siempre escuchar (tanto en desarrollo como en producción en el VPS).
// Antes, se crea en la base lo que falte para esta versión (solo agrega; ver utils/ensureSchema.ts).
ensureSchema()
  .catch((e) => console.error('[esquema] error al verificar la base:', e))
  .finally(() => httpServer.listen(PORT, () => {
  console.log(`🚀 Servidor corriendo en puerto ${PORT}`);
  // Afiliados: claves de configuración por defecto, slugs viejos de productos y tiendas, liberación de comisiones
  ensureAffiliateSettings()
    .then(() => backfillProductSlugs())
    .then(() => backfillStoreSlugs())
    .catch((e) => console.error('[afiliados] inicialización:', e));
  // Imágenes guardadas en base64 antes de esta versión → media_files
  migrateInlineImages().catch((e) => console.error('[imágenes] migración:', e));
  startAffiliateScheduler();
  startAuctionScheduler();
  startOfferScheduler();
  // Prueba gratis de tiendas: clave en Configuración y cierre de pruebas vencidas cada hora
  ensureTrialSetting().catch((e) => console.error('[prueba] configuración:', e));
  startTrialScheduler();
  ensureCreditSetting().catch((e) => console.error('[créditos] configuración:', e));
  // Academia: claves de configuración y vencimiento/recordatorios de membresías cada hora
  ensureAcademySettings().catch((e) => console.error('[academia] configuración:', e));
  // Aulas creadas antes del código para compartir: se les asigna uno
  ensureClassroomCodes().catch((e) => console.error('[academia] códigos de aula:', e));
  startAcademyScheduler();
  // Clases en vivo: aviso 30 min antes y cierre de salas olvidadas, cada 5 min
  startSessionScheduler();
  console.log(`📡 API disponible en http://localhost:${PORT}/api`);
  if (process.env.NODE_ENV === 'production') {
    console.log(`🌐 Frontend servido desde /dist`);
  }
}));

// Export for compatibility
export default app;
