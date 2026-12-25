import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';

export const BRAND_LOGO_FILENAME = 'tresassist-logo.png';
export const BRAND_MARK_FILENAME = 'tresassist-mark.png';

/** `src/lib` y `dist/lib` quedan dos niveles debajo de la raíz del backend. */
export function brandAssetsDir(): string {
  return path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../assets/brand',
  );
}

export function apiPublicBaseUrl(): string {
  if (env.API_PUBLIC_URL !== undefined) {
    return env.API_PUBLIC_URL.replace(/\/$/, '');
  }
  return `http://localhost:${env.PORT}`;
}

export function brandLogoUrl(): string {
  return `${apiPublicBaseUrl()}/brand/${BRAND_LOGO_FILENAME}`;
}
