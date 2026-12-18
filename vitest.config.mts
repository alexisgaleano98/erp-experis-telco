import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
// El alias "@/..." es el mismo que usa Next (tsconfig), para poder probar las acciones del servidor.
export default defineConfig({ resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)) } }, test: { environment: 'node' } });
