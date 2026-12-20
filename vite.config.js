import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { certifySchedule } from './scripts/daily-schedule.mjs';

export default defineConfig(({ command, isPreview }) => ({
  plugins: [react()],
  base: command === 'build' || isPreview ? '/blockgrid-web/' : '/',
  define: { __DAILY_SEEDS__: JSON.stringify(certifySchedule()) },
}));
