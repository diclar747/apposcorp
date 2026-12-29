import { prisma } from '../utils/prisma.js';

// Créditos: la tasa la fija OSCORP (Configuración → General), nunca la pantalla de quien lo pide.

export const CREDIT_RATE_KEY = 'credit_interest_rate';
export const MAX_CREDIT_RATE = 100;
export const CREDIT_INSTALLMENTS = [3, 6, 12, 18, 24];

/** Tasa de interés mensual (%) vigente. 0 = sin interés. */
export const getCreditRate = async (): Promise<number> => {
  const setting = await prisma.systemSetting.findUnique({ where: { key: CREDIT_RATE_KEY } });
  const rate = Number(setting?.value ?? 0);
  return Number.isFinite(rate) && rate > 0 ? Math.min(rate, MAX_CREDIT_RATE) : 0;
};

/** Crea la clave si no existe (0 = sin interés, igual que hasta ahora). */
export const ensureCreditSetting = async () => {
  await prisma.systemSetting.upsert({
    where: { key: CREDIT_RATE_KEY },
    update: {},
    create: { key: CREDIT_RATE_KEY, value: '0', group: 'general', isPublic: true, description: 'Interés mensual de los créditos, en % (0 = sin interés)' },
  });
};

/** Valida el pedido y arma el plan de cuotas con la tasa vigente. Devuelve { error } si los datos no sirven. */
export const buildCreditPlan = async (body: { amount?: unknown; concept?: unknown; installments?: unknown } | undefined) => {
  const amount = Number(body?.amount);
  const installments = Number(body?.installments);
  const concept = String(body?.concept ?? '').trim();
  if (!Number.isFinite(amount) || amount <= 0) return { error: 'Ingresá un monto válido' };
  if (!CREDIT_INSTALLMENTS.includes(installments)) return { error: `Elegí ${CREDIT_INSTALLMENTS.join(', ')} cuotas` };
  if (!concept) return { error: 'Indicá para qué es el crédito' };

  const interestRate = await getCreditRate();
  const totalInterest = (amount * interestRate * installments) / 100;
  const totalToPay = amount + totalInterest;
  const installmentAmount = totalToPay / installments;
  const today = new Date();
  const paymentSchedule = Array.from({ length: installments }, (_, i) => {
    const dueDate = new Date(today);
    dueDate.setMonth(dueDate.getMonth() + i + 1);
    return { installmentNumber: i + 1, dueDate, amount: installmentAmount, principal: amount / installments, interest: totalInterest / installments };
  });
  return { plan: { amount, concept, installments, interestRate, totalToPay, installmentAmount, paymentSchedule: { create: paymentSchedule } } };
};
