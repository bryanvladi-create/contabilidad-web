export type Rol =
  | 'ADMIN'
  | 'CONTADOR'
  | 'AUDITOR'
  | 'AUDITOR_INTERNO'
  | 'AUDITOR_EXTERNO'
  | 'LECTURA';

export const ETIQUETA_ROL: Record<Rol, string> = {
  ADMIN: 'Dueño',
  CONTADOR: 'Contador',
  AUDITOR: 'Auditor',
  AUDITOR_INTERNO: 'Auditor Interno',
  AUDITOR_EXTERNO: 'Auditor Externo',
  LECTURA: 'Lectura',
};

/** Permiso temporal de edición tal como llega en la sesión. */
export interface PermisoTemporal {
  vigente: boolean;
  expiraEn: string | null;
}

/**
 * ¿Hay un permiso temporal de edición vigente? El servidor lo evalúa en cada petición (activo y sin vencer), pero la
 * sesión solo guarda una foto tomada al iniciar sesión o cambiar de empresa. Por eso, además del indicador `vigente`,
 * se comprueba el vencimiento con la hora actual: sin fecha válida, o con la fecha ya pasada, no está vigente.
 */
export function permisoTemporalVigente(
  permisos: PermisoTemporal | null | undefined,
  ahora: number = Date.now(),
): boolean {
  if (permisos?.vigente !== true || typeof permisos.expiraEn !== 'string') return false;
  const vence = Date.parse(permisos.expiraEn);
  return Number.isFinite(vence) && vence > ahora;
}

export function etiquetaRol(rol: string | null | undefined): string {
  if (!rol) return '—';
  return ETIQUETA_ROL[rol as Rol] ?? rol;
}

/** Orden que se usa en los dropdowns de creación (sin el legacy AUDITOR). */
export const ROLES_CREACION: Rol[] = [
  'ADMIN',
  'CONTADOR',
  'AUDITOR_EXTERNO',
  'AUDITOR_INTERNO',
  'LECTURA',
];

/** Orden que se usa en el dropdown inline de la tabla (incluye legacy para no romper selección). */
export const ROLES_TODOS: Rol[] = [
  'ADMIN',
  'CONTADOR',
  'AUDITOR_EXTERNO',
  'AUDITOR_INTERNO',
  'AUDITOR',
  'LECTURA',
];