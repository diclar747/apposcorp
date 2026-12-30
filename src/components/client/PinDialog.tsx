import { useState, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { motion } from 'framer-motion';
import { Shield, Lock, Mail, AlertCircle, Fingerprint } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { walletApi } from '@/lib/api';

interface PinDialogProps {
  open: boolean;
  onClose: () => void;
  /**
   * setup y reset: el diálogo crea o reemplaza el PIN (con el código del email) y después llama a
   * onPinSubmit con el PIN nuevo. verify ofrece "Olvidé mi PIN", que pasa a reset sin cerrar el diálogo.
   */
  mode: 'setup' | 'verify' | 'reset';
  onPinSubmit: (pin: string) => Promise<boolean>;
  title?: string;
  description?: string;
}

export function PinDialog({ open, onClose, mode, onPinSubmit, title, description }: PinDialogProps) {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [step, setStep] = useState<'enter' | 'confirm' | 'code'>('enter');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [resendIn, setResendIn] = useState(0);
  const [forgot, setForgot] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const isReset = mode === 'reset' || forgot;
  const isVerify = mode === 'verify' && !forgot;

  // Reset state when dialog opens/closes
  useEffect(() => {
    if (open) {
      setPin('');
      setConfirmPin('');
      setStep('enter');
      setCode('');
      setSentTo('');
      setResendIn(0);
      setForgot(false);
      setError('');
      setLoading(false);
    }
  }, [open]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn(resendIn - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  // El campo está bloqueado mientras se envía o se verifica: al liberarse, el cursor vuelve ahí
  useEffect(() => {
    if (!loading && (step !== 'code' || sentTo)) input.current?.focus();
  }, [step, sentTo, loading, forgot]);

  const sendCode = async () => {
    setLoading(true);
    setError('');
    setCode('');
    try {
      const { email, resendIn: wait } = await walletApi.sendPinCode(isReset);
      setSentTo(email);
      setResendIn(wait);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No pudimos enviarte el código');
    } finally {
      setLoading(false);
    }
  };

  const handleCode = async (value: string) => {
    setLoading(true);
    setError('');
    try {
      await walletApi.setPin(confirmPin, value, isReset);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al guardar el PIN');
      setCode('');
      setLoading(false);
      return;
    }
    toast.success(isReset ? 'PIN restablecido correctamente' : 'PIN creado correctamente');
    if (!(await onPinSubmit(confirmPin))) onClose();
    setLoading(false);
  };

  const handleComplete = async (value: string) => {
    if (isVerify) {
      setLoading(true);
      setError('');
      const result = await onPinSubmit(value);
      setLoading(false);
      if (!result) {
        setError('PIN incorrecto. Intenta de nuevo.');
        setPin('');
      }
    } else {
      if (step === 'enter') {
        setConfirmPin(value);
        setStep('confirm');
        setPin('');
        setError('');
      } else {
        // Confirm step
        if (value !== confirmPin) {
          setError('Los PINs no coinciden. Intenta de nuevo.');
          setPin('');
          setStep('enter');
          setConfirmPin('');
        } else {
          setStep('code');
          await sendCode();
        }
      }
    }
  };

  const getTitle = () => {
    if (title) return title;
    if (!isVerify) {
      return step === 'enter' ? (isReset ? 'Nuevo PIN' : 'Crear PIN de Transacción') : step === 'confirm' ? 'Confirmar PIN' : 'Revisá tu email';
    }
    return 'Ingresa tu PIN';
  };

  const getDescription = () => {
    if (description && isVerify) return description;
    if (!isVerify) {
      if (step === 'code') {
        return sentTo
          ? `Ingresá el código de 6 dígitos que enviamos a ${sentTo}. Si no lo ves, mirá en spam.`
          : 'Te enviamos un código por email para confirmar que sos vos';
      }
      return step === 'enter'
        ? isReset
          ? 'Elegí un PIN nuevo de 4 dígitos. Después te enviamos un código por email para confirmarlo.'
          : 'Crea un PIN de 4 dígitos para proteger tus pagos'
        : 'Ingresa el mismo PIN para confirmar';
    }
    return 'Ingresa tu PIN de 4 dígitos para confirmar';
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm glass-premium border-white/10 rounded-[2rem]">
        <DialogHeader className="text-center items-center">
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 200, damping: 15 }}
            className="relative mb-2"
          >
            <div className="w-16 h-16 bg-blue-500/10 rounded-2xl flex items-center justify-center border border-blue-500/20 shadow-lg">
              {step === 'code' ? (
                <Mail className="w-8 h-8 text-blue-500" />
              ) : !isVerify ? (
                <Shield className="w-8 h-8 text-blue-500" />
              ) : (
                <Lock className="w-8 h-8 text-blue-500" />
              )}
            </div>
            {/* Decorative fingerprint */}
            <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-blue-600/20 flex items-center justify-center border border-blue-500/20">
              <Fingerprint className="w-3 h-3 text-blue-400" />
            </div>
          </motion.div>
          <DialogTitle className="text-center font-black tracking-tight text-lg">{getTitle()}</DialogTitle>
          <DialogDescription className="text-center text-xs text-muted-foreground/60">{getDescription()}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center space-y-5 py-4">
          {/* Step indicator for setup */}
          {!isVerify && (
            <div className="flex gap-2">
              {['enter', 'confirm', 'code'].map((s, i, all) => (
                <div key={s} className="flex items-center gap-2">
                  <div className={`w-2 h-2 rounded-full transition-all ${s === step ? 'bg-blue-500 scale-125' : all.indexOf(step) > i ? 'bg-blue-500' : 'bg-white/10'}`} />
                </div>
              ))}
            </div>
          )}

          {step === 'code' ? (
            <InputOTP
              key="code"
              maxLength={6}
              value={code}
              onChange={(val) => {
                setCode(val);
                setError('');
              }}
              onComplete={handleCode}
              disabled={loading || !sentTo}
              ref={input}
              aria-label="Código de 6 dígitos"
            >
              <InputOTPGroup className="gap-1.5">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <InputOTPSlot key={i} index={i} className="w-11 h-14 text-xl font-black rounded-xl border-white/10 bg-white/5" />
                ))}
              </InputOTPGroup>
            </InputOTP>
          ) : (
            <InputOTP
              key="pin"
              maxLength={4}
              value={pin}
              onChange={(val) => {
                setPin(val);
                setError('');
              }}
              onComplete={handleComplete}
              disabled={loading}
              ref={input}
              aria-label="PIN de 4 dígitos"
            >
              <InputOTPGroup className="gap-3">
                <InputOTPSlot index={0} className="w-16 h-16 text-2xl font-black rounded-2xl border-white/10 bg-white/5" />
                <InputOTPSlot index={1} className="w-16 h-16 text-2xl font-black rounded-2xl border-white/10 bg-white/5" />
                <InputOTPSlot index={2} className="w-16 h-16 text-2xl font-black rounded-2xl border-white/10 bg-white/5" />
                <InputOTPSlot index={3} className="w-16 h-16 text-2xl font-black rounded-2xl border-white/10 bg-white/5" />
              </InputOTPGroup>
            </InputOTP>
          )}

          {error && (
            <motion.div
              initial={{ opacity: 0, y: -5 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-center gap-2 text-rose-500 text-xs font-bold bg-rose-500/10 px-4 py-2 rounded-xl border border-rose-500/20"
            >
              <AlertCircle className="w-3.5 h-3.5" />
              <span>{error}</span>
            </motion.div>
          )}

          {loading && (
            <p className="text-[10px] text-blue-500 font-black uppercase tracking-[0.2em] animate-pulse">{step === 'code' && !sentTo ? 'Enviando código...' : 'Verificando...'}</p>
          )}

          {isVerify && !loading && (
            <Button
              variant="link"
              onClick={() => {
                setForgot(true);
                setPin('');
                setError('');
              }}
              className="h-auto p-0 text-xs font-bold text-blue-500"
            >
              Olvidé mi PIN
            </Button>
          )}

          {step === 'code' && !loading && (
            <Button variant="link" onClick={sendCode} disabled={resendIn > 0} className="h-auto p-0 text-xs font-bold text-blue-500">
              {resendIn > 0 ? `Reenviar código en ${resendIn} s` : 'Reenviar código'}
            </Button>
          )}
        </div>

        <div className="flex justify-center pb-2">
          <Button
            variant="ghost"
            onClick={onClose}
            disabled={loading}
            className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground/40 hover:text-foreground rounded-xl"
          >
            Cancelar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
