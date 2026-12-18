import { UsuarioSesion } from './auth.service';
import { puedeAccederPorRol } from './rol.guard';
import { Rol } from './roles.util';

const ROLES_AUDITOR: readonly Rol[] = ['AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO'];

/** Roles que pueden consultar la auditoría interna (GET /audit-logs). Lo usan la ruta /auditoria y el menú. */
export const ROLES_AUDITORIA: readonly Rol[] = ['ADMIN', ...ROLES_AUDITOR];

interface ReglaEdicion {
  /** Roles de `@Roles(...)` del endpoint del servidor. */
  readonly roles: readonly Rol[];
  /** Endpoints protegidos solo por SuperAdminGuard (sin `@Roles`). */
  readonly soloSuperadmin?: boolean;
}

/**
 * Reglas de edición del frontend, una por operación, copiadas de los `@Roles` de los controladores del backend.
 * El superadmin siempre pasa (RolesGuard). El permiso temporal de edición equivale a CONTADOR únicamente en las operaciones
 * cuyos roles incluyen CONTADOR: no es un privilegio general (p. ej. no permite escribir notas de auditoría ni reabrir períodos).
 */
export const REGLAS_EDICION = {
  // asientos.controller.ts
  'asientos.crear': { roles: ['CONTADOR'] }, //                     POST   /asientos
  'asientos.reemplazar': { roles: ['CONTADOR'] }, //                POST   /asientos/:id/reemplazar (anular)
  'asientos.gestionar': { roles: ['ADMIN', 'CONTADOR'] }, //        PATCH  /asientos/:id/confirmar · /editar · DELETE /asientos/:id
  'asientos.notas': { roles: ROLES_AUDITOR }, //                    POST   /asientos/:id/notas · /revisar · DELETE /revisar
  // conciliacion.controller.ts (todos los endpoints, incluido el historial)
  'conciliacion.gestionar': { roles: ['CONTADOR'] },
  // plan-cuentas, clientes y proveedores
  'plan-cuentas.escribir': { roles: ['CONTADOR'] }, //              POST /plan-cuentas · PATCH /plan-cuentas/:id
  'clientes.escribir': { roles: ['CONTADOR'] }, //                  POST /clientes · PATCH · DELETE
  'formas-pago.escribir': { roles: ['CONTADOR'] },
  'inventario.escribir': { roles: ['CONTADOR'] },
  'proveedores.escribir': { roles: ['CONTADOR'] }, //               POST /proveedores · PATCH · DELETE
  // periodos.controller.ts
  'periodos.cerrar': { roles: ['CONTADOR'] }, //                    POST /periodos/cerrar · /cerrar-mes
  'periodos.reabrir': { roles: [], soloSuperadmin: true }, //       POST /periodos/reabrir · /reabrir-mes (SuperAdminGuard)
  // reportes.controller.ts
  'notas-periodo.escribir': { roles: ['ADMIN', 'CONTADOR', ...ROLES_AUDITOR] }, // POST /reportes/notas-periodo
} as const satisfies Record<string, ReglaEdicion>;

export type OperacionEdicion = keyof typeof REGLAS_EDICION;

type UsuarioConPermisos = Parameters<typeof puedeAccederPorRol>[0];

/**
 * ¿Puede el usuario realizar esta operación de edición? Misma regla que RolesGuard del servidor:
 * superadmin → sí; rol incluido → sí; permiso temporal vigente → sí solo si la operación admite CONTADOR.
 * Es una comodidad de la interfaz (mostrar u ocultar acciones): la autorización real la aplica siempre el servidor.
 */
export function puedeEditar(
  usuario: UsuarioConPermisos | UsuarioSesion | null | undefined,
  operacion: OperacionEdicion,
  ahora: number = Date.now(),
): boolean {
  const regla: ReglaEdicion = REGLAS_EDICION[operacion];
  return puedeAccederPorRol(usuario, regla.roles, regla.soloSuperadmin === true, regla.roles.includes('CONTADOR'), ahora);
}
