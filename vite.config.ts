import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages(/jesa-game/ 하위 경로)에서도 그대로 돌도록 상대 경로로 빌드한다.
export default defineConfig({
  plugins: [react()],
  base: './',
});
