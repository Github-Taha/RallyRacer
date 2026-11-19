import { defineConfig } from 'vite';

// Allow tunnels (ngrok) to reach the dev/preview servers.
// ngrok's free tier rotates the subdomain every session, so a leading dot
// allows any subdomain via Vite's domain-suffix matching.
export default defineConfig({
  server: {
    allowedHosts: ['.ngrok-free.app', '.ngrok.app'],
  },
  preview: {
    allowedHosts: ['.ngrok-free.app', '.ngrok.app'],
  },
});
