/**
 * URL base de la API. Se puede cambiar sin recompilar editando public/config.js
 * (window.__CG_API_URL__). Por defecto apunta a la API local del derivado.
 */
declare global {
  interface Window {
    __CG_API_URL__?: string;
  }
}

export const API_URL_POR_DEFECTO = 'http://localhost:3000';

/**
 * Normaliza la URL configurada: recorta espacios y quita las barras finales para que
 * `${API_URL}/auth/login` nunca produzca `//auth/login`. Si no hay valor utilizable, usa la URL por defecto.
 */
export function normalizarApiUrl(valor: unknown, porDefecto: string = API_URL_POR_DEFECTO): string {
  if (typeof valor !== 'string') return porDefecto;
  const limpio = valor.trim().replace(/\/+$/, '');
  return limpio === '' ? porDefecto : limpio;
}

export const API_URL: string = normalizarApiUrl(
  typeof window !== 'undefined' ? window.__CG_API_URL__ : undefined,
);
