import crypto from 'crypto';
import { allowAttempt, clearAttempts } from '../utils/attempts.js';

// Código por email para crear el PIN o restablecerlo: prueba que quien lo hace es el dueño de la cuenta y no alguien
// que encontró la sesión abierta. En memoria: hay un solo proceso; si se reinicia, se pide otro código.
const CODE_MINUTES = 10;
const RESEND_SECONDS = 60;
const codes = new Map<string, { hash: string; expires: number; sentAt: number }>();

type Failure = { status: number; error: string };

const hashCode = (userId: string, code: string) => crypto.createHash('sha256').update(`${userId}:${code}`).digest('hex');

/** an***@gmail.com: alcanza para que el dueño sepa dónde mirar. */
const maskEmail = (email: string) => email.replace(/^(.{1,2})[^@]*/, '$1***');

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const sendCodeEmail = async (email: string, firstName: string, code: string, isReset: boolean) => {
  const verb = isReset ? 'restablecer' : 'crear';
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.log(`MODO DEMO: Código para ${verb} el PIN ->`, code);
    return;
  }
  const nodemailer = await import('nodemailer');
  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
  const warning = 'Si no fuiste vos, no compartas este código con nadie y cambiá tu contraseña: alguien puede tener abierta tu cuenta.';
  await transporter.sendMail({
    from: `"Oscorp Security" <${process.env.SMTP_USER}>`,
    to: email,
    subject: `${code} es tu código para ${verb} tu PIN - Oscorp`,
    text: `Hola ${firstName},\n\nTu código para ${verb} el PIN de tu billetera es: ${code}\n\nVence en ${CODE_MINUTES} minutos.\n\n${warning}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 10px;">
        <h2 style="color: #1e293b; text-align: center;">${isReset ? 'Restablecé' : 'Creá'} tu PIN de transacción</h2>
        <p style="color: #475569; font-size: 16px;">Hola ${escapeHtml(firstName)},</p>
        <p style="color: #475569; font-size: 16px;">Ingresá este código en Oscorp para ${verb} el PIN de tu billetera:</p>
        <p style="color: #1e293b; font-size: 32px; font-weight: bold; letter-spacing: 8px; text-align: center; margin: 30px 0;">${code}</p>
        <p style="color: #475569; font-size: 14px;">Vence en ${CODE_MINUTES} minutos.</p>
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
        <p style="color: #94a3b8; font-size: 12px; text-align: center;">${warning}</p>
      </div>
    `,
  });
};

/**
 * Manda un código nuevo (el anterior deja de valer) y espera al correo para avisar si no salió.
 * Si acaba de mandar uno, no repite: ese sigue sirviendo y `resendIn` dice cuándo se puede pedir otro.
 */
export const sendPinCode = async (user: { id: string; email: string; firstName: string }, isReset = false): Promise<Failure | { email: string; resendIn: number }> => {
  const now = Date.now();
  for (const [k, v] of codes) if (v.expires <= now) codes.delete(k);

  const previous = codes.get(user.id);
  const wait = previous ? Math.ceil((previous.sentAt + RESEND_SECONDS * 1000 - now) / 1000) : 0;
  if (wait > 0) return { email: maskEmail(user.email), resendIn: wait };
  if (!allowAttempt(`pin-code-send:${user.id}`, 5)) return { status: 429, error: 'Pediste demasiados códigos. Esperá 15 minutos.' };

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const entry = { hash: hashCode(user.id, code), expires: now + CODE_MINUTES * 60 * 1000, sentAt: now };
  codes.set(user.id, entry);
  try {
    await sendCodeEmail(user.email, user.firstName, code, isReset);
  } catch (error) {
    console.error('[EMAIL ERROR] Código del PIN:', error);
    if (codes.get(user.id) === entry) codes.delete(user.id);
    return { status: 502, error: 'No pudimos enviarte el código. Probá de nuevo en unos minutos.' };
  }
  return { email: maskEmail(user.email), resendIn: RESEND_SECONDS };
};

/** Compara el código (5 intentos cada 15 minutos) y lo gasta si acertó. null = correcto. */
export const redeemPinCode = (userId: string, code: unknown): Failure | null => {
  if (!code) return { status: 400, error: 'Ingresá el código que te enviamos por email' };
  const attemptKey = `pin-code:${userId}`;
  if (!allowAttempt(attemptKey, 5)) return { status: 429, error: 'Demasiados intentos con el código. Esperá 15 minutos.' };
  const entry = codes.get(userId);
  if (!entry || entry.expires <= Date.now()) return { status: 400, error: 'El código venció. Pedí uno nuevo.' };
  if (entry.hash !== hashCode(userId, String(code).trim())) return { status: 400, error: 'Código incorrecto' };
  codes.delete(userId);
  clearAttempts(attemptKey);
  return null;
};
