import { writeFile } from 'node:fs/promises';

const urlApi = process.env.CG_API_URL?.trim();
if (!urlApi) {
  if (process.env.NETLIFY === 'true') throw new Error('Falta CG_API_URL para configurar la política de seguridad.');
  process.exit(0);
}

const api = new URL(urlApi);
if (api.protocol !== 'https:' || api.href !== api.origin + '/') {
  throw new Error('CG_API_URL debe indicar solo el origen HTTPS de la API.');
}

const politica = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  `connect-src 'self' ${api.origin}`,
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
].join('; ');

const cabeceras = `/*
  Content-Security-Policy: ${politica}
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), geolocation=(), microphone=()

/config.js
  Cache-Control: no-store
`;

await writeFile(new URL('../dist/contabilidad-general-web/browser/_headers', import.meta.url), cabeceras);
