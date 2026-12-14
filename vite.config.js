import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `npm run dev`   → plain http://localhost:5173 for desktop.
// `npm run phone` → https on your Wi-Fi network (port 5443) so phones allow tilt steering.
//                   Phones only share motion sensors with HTTPS pages. The certificate is
//                   self-signed, so the phone shows a warning once; tap through it.
// `npm run build`  → dist/ with relative asset paths, so it works on GitHub Pages
//                   at https://wr-max52.github.io/laser-bike-race/.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'phone' ? [basicSsl({ name: 'laser-bike-race' })] : [],
  server: mode === 'phone' ? { host: true, port: 5443, strictPort: true } : {},
}));
