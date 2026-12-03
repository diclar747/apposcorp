import { useCallback, useEffect, useRef, useState } from 'react';

// Grabar notas de voz con el micrófono (MediaRecorder del navegador). Máximo 5 minutos.
export const VOICE_MAX_SECONDS = 5 * 60;

const pickMime = () => {
  const options = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  if (typeof MediaRecorder === 'undefined') return null;
  return options.find((m) => MediaRecorder.isTypeSupported?.(m)) ?? '';
};

export function useVoiceRecorder(onDone: (file: File, seconds: number) => void) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const rec = useRef<{ mr: MediaRecorder; stream: MediaStream; chunks: Blob[]; started: number; send: boolean; timer: number; ctx?: AudioContext; raf?: number } | null>(null);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });

  const cleanup = () => {
    const r = rec.current;
    if (!r) return;
    clearInterval(r.timer);
    if (r.raf) cancelAnimationFrame(r.raf);
    r.ctx?.close().catch(() => {});
    r.stream.getTracks().forEach((t) => t.stop());
  };

  const stop = useCallback((send: boolean) => {
    const r = rec.current;
    if (!r) return;
    r.send = send;
    if (r.mr.state !== 'inactive') r.mr.stop();
    else { cleanup(); rec.current = null; setRecording(false); }
  }, []);

  const start = useCallback(async () => {
    const mime = pickMime();
    if (mime === null || !navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no permite grabar audio');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      throw new Error('No se pudo usar el micrófono. Revisá el permiso del navegador.');
    }
    const mr = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 48_000 } : undefined);
    const state = { mr, stream, chunks: [] as Blob[], started: Date.now(), send: false, timer: 0 as number, ctx: undefined as AudioContext | undefined, raf: undefined as number | undefined };
    mr.ondataavailable = (e) => { if (e.data.size) state.chunks.push(e.data); };
    mr.onstop = () => {
      const secs = (Date.now() - state.started) / 1000;
      cleanup();
      rec.current = null;
      setRecording(false);
      setSeconds(0);
      setLevel(0);
      if (state.send && secs >= 0.8 && state.chunks.length) {
        const type = (mr.mimeType || mime || 'audio/webm').split(';')[0];
        const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
        done.current(new File(state.chunks, `nota-de-voz-${stamp}.${ext}`, { type }), Math.round(secs));
      }
    };
    // Nivel del micrófono para la animación mientras graba
    try {
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
        setLevel(Math.min(1, peak / 64));
        state.raf = requestAnimationFrame(tick);
      };
      state.ctx = ctx;
      tick();
    } catch { /* sin animación */ }
    state.timer = window.setInterval(() => {
      const s = Math.floor((Date.now() - state.started) / 1000);
      setSeconds(s);
      if (s >= VOICE_MAX_SECONDS) stop(true);
    }, 250);
    rec.current = state;
    mr.start(1000);
    setSeconds(0);
    setRecording(true);
  }, [stop]);

  // Si se desmonta grabando, se descarta la grabación y se libera el micrófono
  useEffect(() => () => {
    const r = rec.current;
    if (!r) return;
    r.send = false;
    if (r.mr.state !== 'inactive') r.mr.stop();
  }, []);

  return { recording, seconds, level, start, stop };
}
