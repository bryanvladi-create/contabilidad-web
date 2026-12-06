import { API_URL, API_URL_POR_DEFECTO, normalizarApiUrl } from './api.config';

describe('normalizarApiUrl', () => {
  it('usa la URL por defecto cuando no hay valor configurado', () => {
    expect(normalizarApiUrl(undefined)).toBe(API_URL_POR_DEFECTO);
    expect(normalizarApiUrl(null)).toBe(API_URL_POR_DEFECTO);
    expect(normalizarApiUrl('')).toBe(API_URL_POR_DEFECTO);
    expect(normalizarApiUrl('   ')).toBe(API_URL_POR_DEFECTO);
    expect(normalizarApiUrl(42)).toBe(API_URL_POR_DEFECTO);
  });

  it('conserva una URL válida sin barra final', () => {
    expect(normalizarApiUrl('https://api.midominio.com')).toBe('https://api.midominio.com');
    expect(normalizarApiUrl('http://localhost:3000')).toBe('http://localhost:3000');
  });

  it('quita las barras finales para que no aparezca // al concatenar rutas', () => {
    expect(normalizarApiUrl('https://api.midominio.com/')).toBe('https://api.midominio.com');
    expect(normalizarApiUrl('https://api.midominio.com///')).toBe('https://api.midominio.com');
    expect(`${normalizarApiUrl('https://api.midominio.com/')}/auth/login`).toBe('https://api.midominio.com/auth/login');
  });

  it('recorta espacios alrededor', () => {
    expect(normalizarApiUrl('  https://api.midominio.com/  ')).toBe('https://api.midominio.com');
  });

  it('conserva un subdirectorio de la API', () => {
    expect(normalizarApiUrl('https://midominio.com/api/')).toBe('https://midominio.com/api');
  });

  it('una cadena formada solo por barras cae a la URL por defecto', () => {
    expect(normalizarApiUrl('///')).toBe(API_URL_POR_DEFECTO);
  });

  it('API_URL nunca termina en barra', () => {
    expect(API_URL.endsWith('/')).toBe(false);
  });
});
