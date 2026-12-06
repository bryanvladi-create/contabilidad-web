/**
 * Reglas puras de la sesión: por qué se cerró y a dónde volver después de iniciar sesión otra vez.
 * No dependen de Angular ni del DOM, por eso se prueban de forma aislada.
 */

export type MotivoCierreSesion =
  | 'expirada'
  | 'sesion-invalida'
  | 'sesion-revocada'
  | 'acceso-empresa-revocado'
  | 'empresa-inactiva'
  | 'sin-empresa-autorizada'
  | 'credenciales-cambiadas'
  | 'password-cambiada'
  | 'sesiones-cerradas'
  | 'otro';

export interface AvisoSesion {
  /** `advertencia`: la sesión se cerró sin que el usuario lo pidiera. `exito`: el usuario lo pidió y se completó. */
  tipo: 'exito' | 'advertencia';
  motivo: MotivoCierreSesion;
  mensaje: string;
}

export const MENSAJE_SESION_EXPIRADA = 'Tu sesión expiró. Inicia sesión nuevamente.';
export const MENSAJE_SESION_INVALIDA = 'Tu sesión ya no es válida. Inicia sesión nuevamente.';

const normalizar = (texto: string): string =>
  texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Extrae el `message` del cuerpo de un error HTTP de NestJS (texto, o lista de textos unida por comas). */
export function extraerMensajeError(cuerpo: unknown): string | null {
  const mensaje = (cuerpo as { message?: unknown } | null | undefined)?.message;
  if (typeof mensaje === 'string') return mensaje.trim() || null;
  if (Array.isArray(mensaje)) {
    const unido = mensaje.filter((m): m is string => typeof m === 'string').join(', ').trim();
    return unido || null;
  }
  return null;
}

/**
 * Determina por qué el backend rechazó una sesión (HTTP 401 en una ruta protegida), a partir del mensaje real que envía.
 * Los mensajes específicos del servidor se conservan tal cual. El `Unauthorized` genérico (token vencido, ausente o
 * malformado: el guard JWT del backend no lo personaliza) se distingue comparando la expiración del token local.
 */
export function clasificarErrorSesion(
  mensajeServidor: string | null,
  tokenExpirado: boolean,
): { motivo: MotivoCierreSesion; mensaje: string } {
  const texto = (mensajeServidor ?? '').trim();
  const n = normalizar(texto);
  const conservar = (motivo: MotivoCierreSesion) => ({ motivo, mensaje: texto });

  if (n.includes('acceso a esta empresa fue revocado')) return conservar('acceso-empresa-revocado');
  if (n.includes('empresa de esta sesion esta inactiva')) return conservar('empresa-inactiva');
  if (n.includes('no tiene una empresa autorizada')) return conservar('sin-empresa-autorizada');
  if (n.includes('credenciales cambiaron')) return conservar('credenciales-cambiadas');
  if (n.includes('sesion') && n.includes('revocada')) return conservar('sesion-revocada');
  if (n.startsWith('sesion invalida')) return conservar('sesion-invalida');

  if (texto === '' || n === 'unauthorized') {
    return tokenExpirado
      ? { motivo: 'expirada', mensaje: MENSAJE_SESION_EXPIRADA }
      : { motivo: 'sesion-invalida', mensaje: MENSAJE_SESION_INVALIDA };
  }
  return conservar('otro');
}

const ORIGEN_FICTICIO = 'http://app.invalid';
const LONGITUD_MAXIMA = 2000;

/**
 * Devuelve la ruta de retorno solo si es una ruta INTERNA de la aplicación; si no, `null`.
 * Rechaza URLs absolutas, con esquema o host, `//host`, barras invertidas, caracteres de control,
 * valores demasiado largos y las rutas `/` y `/login` (no tiene sentido volver a ellas).
 * Es solo la primera barrera: al navegar, el router vuelve a pasar por los guards y permisos de cada ruta.
 */
export function rutaRetornoSegura(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  if (valor.length === 0 || valor.length > LONGITUD_MAXIMA) return null;
  if (!valor.startsWith('/') || valor.startsWith('//')) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u001f\u007f]/.test(valor)) return null;

  let url: URL;
  try {
    url = new URL(valor, ORIGEN_FICTICIO);
  } catch {
    return null;
  }
  if (url.origin !== ORIGEN_FICTICIO) return null;

  const ruta = url.pathname;
  if (ruta.startsWith('//')) return null; // p. ej. '/..//host' normalizado
  if (ruta === '/' || ruta === '/login' || ruta.startsWith('/login/')) return null;
  return ruta + url.search + url.hash;
}
