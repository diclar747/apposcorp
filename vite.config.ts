import path from "path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { inspectAttr } from 'kimi-plugin-inspect-react'

// https://vite.dev/config/
export default defineConfig({
  base: '/',
  // El inspector agrega code-path="archivo:línea" a cada elemento: solo en desarrollo (en producción infla el bundle y expone rutas)
  plugins: [{ ...inspectAttr(), apply: 'serve' as const }, react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Librerías grandes en paquetes propios: quedan en caché entre deploys y cada pantalla baja solo lo que usa
        manualChunks(id) {
          // Helpers internos (precarga de Vite, CommonJS): al paquete base, si no Rollup los mete en pdf/charts y la portada baja todo
          if (id.includes('vite/preload-helper') || id.includes('commonjsHelpers')) return 'react';
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler|clsx|tailwind-merge)\//.test(id)) return 'react';
          if (/node_modules\/(recharts|d3-[^/]+|victory-vendor|internmap)\//.test(id)) return 'charts';
          if (/node_modules\/(framer-motion|motion-dom|motion-utils)\//.test(id)) return 'motion';
          if (/node_modules\/@radix-ui\//.test(id)) return 'radix';
          if (/node_modules\/(livekit-client|@livekit)\//.test(id)) return 'livekit';
          if (/node_modules\/(socket\.io-client|engine\.io-client|socket\.io-parser)\//.test(id)) return 'realtime';
          if (/node_modules\/(jspdf|html2canvas|dompurify|canvg)\//.test(id)) return 'pdf';
          if (/node_modules\/xlsx\//.test(id)) return 'xlsx';
          return undefined;
        },
      },
    },
  },
  server: {
    allowedHosts: ["oscorp.com.py", "www.oscorp.com.py", "oscorp.host.cnid.com.py"],
    proxy: {
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
        secure: false,
        ws: true, // chat del aula (socket.io en /api/socket.io)
      },
    },
  },
});
