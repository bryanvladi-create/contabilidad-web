import { UsuarioSesion } from './auth.service';
import { OperacionEdicion, REGLAS_EDICION, ROLES_AUDITORIA, puedeEditar } from './permisos.util';
import { puedeAccederPorRol } from './rol.guard';
import { permisoTemporalVigente } from './roles.util';

const AHORA = Date.parse('2026-11-01T12:00:00Z');
const FUTURO = '2026-11-01T12:30:00Z'; // dentro de 30 min
const PASADO = '2026-11-01T11:59:00Z'; // venció hace 1 min

type Temporal = 'ninguno' | 'vigente' | 'vencido' | 'inactivo';

function usuario(rol: string | null, opciones: { superadmin?: boolean; temporal?: Temporal; empresaId?: string | null } = {}): UsuarioSesion {
  const { superadmin = false, temporal = 'ninguno', empresaId = 'e1' } = opciones;
  const permisosExtra = {
    ninguno: { vigente: false, expiraEn: null },
    vigente: { vigente: true, expiraEn: FUTURO },
    // La sesión se guardó cuando el permiso estaba vigente (vigente: true) y ya venció.
    vencido: { vigente: true, expiraEn: PASADO },
    // Permiso desactivado aunque conserve una fecha futura.
    inactivo: { vigente: false, expiraEn: FUTURO },
  }[temporal];
  return { id: 'u', email: 'x@example.test', nombreCompleto: 'X', esSuperadmin: superadmin, rol, empresaId, permisosExtra };
}

describe('permisoTemporalVigente', () => {
  it('vigente: indicador activo y vencimiento en el futuro', () => {
    expect(permisoTemporalVigente({ vigente: true, expiraEn: FUTURO }, AHORA)).toBe(true);
  });

  it('vencido: el indicador sigue activo en la sesión pero la fecha ya pasó', () => {
    expect(permisoTemporalVigente({ vigente: true, expiraEn: PASADO }, AHORA)).toBe(false);
  });

  it('vence exactamente en este instante: ya no está vigente', () => {
    expect(permisoTemporalVigente({ vigente: true, expiraEn: '2026-11-01T12:00:00Z' }, AHORA)).toBe(false);
    expect(permisoTemporalVigente({ vigente: true, expiraEn: '2026-11-01T12:00:00.001Z' }, AHORA)).toBe(true);
  });

  it('indicador inactivo: no está vigente aunque la fecha sea futura', () => {
    expect(permisoTemporalVigente({ vigente: false, expiraEn: FUTURO }, AHORA)).toBe(false);
  });

  it('sin fecha, con fecha ilegible o sin permisos: no está vigente', () => {
    expect(permisoTemporalVigente({ vigente: true, expiraEn: null }, AHORA)).toBe(false);
    expect(permisoTemporalVigente({ vigente: true, expiraEn: 'no-es-una-fecha' }, AHORA)).toBe(false);
    expect(permisoTemporalVigente(null, AHORA)).toBe(false);
    expect(permisoTemporalVigente(undefined, AHORA)).toBe(false);
  });
});

describe('puedeAccederPorRol — el vencimiento también aplica a las rutas con permiteExtra', () => {
  it('un permiso temporal vencido ya no abre una ruta de CONTADOR; uno vigente sí', () => {
    expect(puedeAccederPorRol(usuario('LECTURA', { temporal: 'vigente' }), ['CONTADOR'], false, true, AHORA)).toBe(true);
    expect(puedeAccederPorRol(usuario('LECTURA', { temporal: 'vencido' }), ['CONTADOR'], false, true, AHORA)).toBe(false);
  });
});

/**
 * Matriz esperada, escrita a mano a partir de los @Roles del backend y del RolesGuard:
 * - superadmin: siempre;
 * - rol incluido en el endpoint: sí;
 * - permiso temporal vigente: sí, solo si el endpoint admite CONTADOR.
 * Columnas, en este orden: ADMIN, CONTADOR, AUDITOR, AUDITOR_INTERNO, AUDITOR_EXTERNO, LECTURA,
 *                          LECTURA+temporal vigente, AUDITOR+temporal vigente, LECTURA+temporal vencido, SUPERADMIN.
 */
const IDENTIDADES: Array<[string, UsuarioSesion]> = [
  ['ADMIN', usuario('ADMIN')],
  ['CONTADOR', usuario('CONTADOR')],
  ['AUDITOR', usuario('AUDITOR')],
  ['AUDITOR_INTERNO', usuario('AUDITOR_INTERNO')],
  ['AUDITOR_EXTERNO', usuario('AUDITOR_EXTERNO')],
  ['LECTURA', usuario('LECTURA')],
  ['LECTURA + temporal vigente', usuario('LECTURA', { temporal: 'vigente' })],
  ['AUDITOR + temporal vigente', usuario('AUDITOR', { temporal: 'vigente' })],
  ['LECTURA + temporal vencido', usuario('LECTURA', { temporal: 'vencido' })],
  ['SUPERADMIN', usuario(null, { superadmin: true })],
];
const S = true;
const N = false;
const MATRIZ: Record<OperacionEdicion, boolean[]> = {
  //                          ADM CON AUD INT EXT LEC L+T A+T L+V SUP
  'asientos.crear': /*        */ [N, S, N, N, N, N, S, S, N, S],
  'asientos.reemplazar': /*   */ [N, S, N, N, N, N, S, S, N, S],
  'asientos.gestionar': /*    */ [S, S, N, N, N, N, S, S, N, S],
  'asientos.notas': /*        */ [N, N, S, S, S, N, N, S, N, S], // el temporal NO habilita las notas de auditoría
  'conciliacion.gestionar': /**/ [N, S, N, N, N, N, S, S, N, S],
  'plan-cuentas.escribir': /* */ [N, S, N, N, N, N, S, S, N, S],
  'clientes.escribir': /*     */ [N, S, N, N, N, N, S, S, N, S],
  'proveedores.escribir': /*  */ [N, S, N, N, N, N, S, S, N, S],
  'inventario.escribir': /*  */ [N, S, N, N, N, N, S, S, N, S],
  'formas-pago.escribir': /*  */ [N, S, N, N, N, N, S, S, N, S],
  'periodos.cerrar': /*       */ [N, S, N, N, N, N, S, S, N, S],
  'periodos.reabrir': /*      */ [N, N, N, N, N, N, N, N, N, S], // solo SUPERADMIN; el temporal no lo habilita
  'notas-periodo.escribir': /**/ [S, S, S, S, S, N, S, S, N, S],
};

describe('puedeEditar — matriz de roles y permisos', () => {
  it('cubre todas las operaciones definidas', () => {
    expect(Object.keys(MATRIZ).sort()).toEqual(Object.keys(REGLAS_EDICION).sort());
  });

  describe.each(Object.entries(MATRIZ) as Array<[OperacionEdicion, boolean[]]>)('%s', (operacion, esperado) => {
    it.each(IDENTIDADES.map(([nombre, u], i) => [nombre, u, esperado[i]] as const))('%s → %s', (_nombre, u, permitido) => {
      expect(puedeEditar(u, operacion, AHORA)).toBe(permitido);
    });
  });

  it('sin sesión nadie puede editar', () => {
    for (const operacion of Object.keys(REGLAS_EDICION) as OperacionEdicion[]) {
      expect(puedeEditar(null, operacion, AHORA)).toBe(false);
      expect(puedeEditar(undefined, operacion, AHORA)).toBe(false);
    }
  });

  it('un usuario sin rol y sin permiso no puede editar', () => {
    expect(puedeEditar(usuario(null), 'clientes.escribir', AHORA)).toBe(false);
  });

  it('el permiso temporal inactivo con fecha futura no habilita nada', () => {
    for (const operacion of Object.keys(REGLAS_EDICION) as OperacionEdicion[]) {
      expect(puedeEditar(usuario('LECTURA', { temporal: 'inactivo' }), operacion, AHORA)).toBe(false);
    }
  });

  it('el permiso temporal habilita exactamente las operaciones cuyos roles incluyen CONTADOR', () => {
    const conTemporal = usuario('LECTURA', { temporal: 'vigente' });
    for (const operacion of Object.keys(REGLAS_EDICION) as OperacionEdicion[]) {
      const regla = REGLAS_EDICION[operacion] as { roles: readonly string[]; soloSuperadmin?: boolean };
      expect(puedeEditar(conTemporal, operacion, AHORA), operacion).toBe(!regla.soloSuperadmin && regla.roles.includes('CONTADOR'));
    }
  });

  it('el vencimiento llega en pantalla al avanzar la hora: vigente → vencido', () => {
    const u = usuario('LECTURA', { temporal: 'vigente' });
    expect(puedeEditar(u, 'asientos.crear', AHORA)).toBe(true);
    expect(puedeEditar(u, 'asientos.crear', Date.parse(FUTURO) - 1)).toBe(true);
    expect(puedeEditar(u, 'asientos.crear', Date.parse(FUTURO))).toBe(false);
  });
});

/**
 * Coherencia con el backend. Instantánea de los controladores (`@Roles` y guards) tomada del código del backend:
 * cada endpoint de escritura con la operación del frontend que lo gobierna.
 */
const ENDPOINTS_BACKEND: Array<{ metodo: string; ruta: string; roles: string[] | 'SUPERADMIN'; operacion: OperacionEdicion }> = [
  { metodo: 'POST', ruta: '/asientos', roles: ['CONTADOR'], operacion: 'asientos.crear' },
  { metodo: 'POST', ruta: '/asientos/:id/reemplazar', roles: ['CONTADOR'], operacion: 'asientos.reemplazar' },
  { metodo: 'PATCH', ruta: '/asientos/:id/confirmar', roles: ['ADMIN', 'CONTADOR'], operacion: 'asientos.gestionar' },
  { metodo: 'PATCH', ruta: '/asientos/:id/editar', roles: ['ADMIN', 'CONTADOR'], operacion: 'asientos.gestionar' },
  { metodo: 'DELETE', ruta: '/asientos/:id', roles: ['ADMIN', 'CONTADOR'], operacion: 'asientos.gestionar' },
  { metodo: 'POST', ruta: '/asientos/:id/notas', roles: ['AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO'], operacion: 'asientos.notas' },
  { metodo: 'POST', ruta: '/asientos/:id/revisar', roles: ['AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO'], operacion: 'asientos.notas' },
  { metodo: 'DELETE', ruta: '/asientos/:id/revisar', roles: ['AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO'], operacion: 'asientos.notas' },
  { metodo: 'POST', ruta: '/conciliacion-bancaria', roles: ['CONTADOR'], operacion: 'conciliacion.gestionar' },
  { metodo: 'GET', ruta: '/conciliacion-bancaria/historial', roles: ['CONTADOR'], operacion: 'conciliacion.gestionar' },
  { metodo: 'DELETE', ruta: '/conciliacion-bancaria/historial/:id', roles: ['CONTADOR'], operacion: 'conciliacion.gestionar' },
  { metodo: 'POST', ruta: '/plan-cuentas', roles: ['CONTADOR'], operacion: 'plan-cuentas.escribir' },
  { metodo: 'PATCH', ruta: '/plan-cuentas/:id', roles: ['CONTADOR'], operacion: 'plan-cuentas.escribir' },
  { metodo: 'POST', ruta: '/clientes', roles: ['CONTADOR'], operacion: 'clientes.escribir' },
  { metodo: 'PATCH', ruta: '/clientes/:id', roles: ['CONTADOR'], operacion: 'clientes.escribir' },
  { metodo: 'DELETE', ruta: '/clientes/:id', roles: ['CONTADOR'], operacion: 'clientes.escribir' },
  { metodo: 'POST', ruta: '/formas-pago', roles: ['CONTADOR'], operacion: 'formas-pago.escribir' },
  { metodo: 'PATCH', ruta: '/formas-pago/:id', roles: ['CONTADOR'], operacion: 'formas-pago.escribir' },
  { metodo: 'POST', ruta: '/inventario/productos', roles: ['CONTADOR'], operacion: 'inventario.escribir' },
  { metodo: 'PATCH', ruta: '/inventario/productos/:id', roles: ['CONTADOR'], operacion: 'inventario.escribir' },
  { metodo: 'POST', ruta: '/inventario/vinculos', roles: ['CONTADOR'], operacion: 'inventario.escribir' },
  { metodo: 'POST', ruta: '/proveedores', roles: ['CONTADOR'], operacion: 'proveedores.escribir' },
  { metodo: 'PATCH', ruta: '/proveedores/:id', roles: ['CONTADOR'], operacion: 'proveedores.escribir' },
  { metodo: 'DELETE', ruta: '/proveedores/:id', roles: ['CONTADOR'], operacion: 'proveedores.escribir' },
  { metodo: 'POST', ruta: '/periodos/cerrar', roles: ['CONTADOR'], operacion: 'periodos.cerrar' },
  { metodo: 'POST', ruta: '/periodos/cerrar-mes', roles: ['CONTADOR'], operacion: 'periodos.cerrar' },
  { metodo: 'POST', ruta: '/periodos/reabrir', roles: 'SUPERADMIN', operacion: 'periodos.reabrir' },
  { metodo: 'POST', ruta: '/periodos/reabrir-mes', roles: 'SUPERADMIN', operacion: 'periodos.reabrir' },
  { metodo: 'POST', ruta: '/reportes/notas-periodo', roles: ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO'], operacion: 'notas-periodo.escribir' },
];

/** Réplica fiel de RolesGuard (backend/src/auth/roles.guard.ts) + SuperAdminGuard. */
function autorizaElBackend(
  u: { esSuperadmin: boolean; rol: string | null; tienePermisoExtra: boolean },
  roles: string[] | 'SUPERADMIN',
): boolean {
  if (roles === 'SUPERADMIN') return u.esSuperadmin; // SuperAdminGuard
  if (u.esSuperadmin) return true;
  if (u.rol !== null && roles.includes(u.rol)) return true;
  return u.tienePermisoExtra && roles.includes('CONTADOR');
}

describe('coherencia entre el frontend y los endpoints del backend', () => {
  it('cada operación del frontend usa exactamente los roles de sus endpoints', () => {
    for (const e of ENDPOINTS_BACKEND) {
      const regla = REGLAS_EDICION[e.operacion] as { roles: readonly string[]; soloSuperadmin?: boolean };
      if (e.roles === 'SUPERADMIN') {
        expect(regla.soloSuperadmin, `${e.metodo} ${e.ruta}`).toBe(true);
      } else {
        expect([...regla.roles].sort(), `${e.metodo} ${e.ruta}`).toEqual([...e.roles].sort());
        expect(regla.soloSuperadmin, `${e.metodo} ${e.ruta}`).not.toBe(true);
      }
    }
  });

  it('no hay operaciones sin endpoint ni endpoints sin operación', () => {
    const operaciones = new Set(ENDPOINTS_BACKEND.map((e) => e.operacion));
    expect([...operaciones].sort()).toEqual(Object.keys(REGLAS_EDICION).sort());
  });

  it('la consulta de auditoría (GET /audit-logs) admite ADMIN y los tres auditores, y nada más', () => {
    expect([...ROLES_AUDITORIA].sort()).toEqual(['ADMIN', 'AUDITOR', 'AUDITOR_EXTERNO', 'AUDITOR_INTERNO']);
  });

  const ROLES = ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'];
  const ESTADOS: Array<[Temporal, boolean]> = [['ninguno', false], ['vigente', true], ['vencido', false], ['inactivo', false]];

  it.each(ENDPOINTS_BACKEND.map((e) => [`${e.metodo} ${e.ruta}`, e] as const))(
    '%s: el frontend y el servidor deciden igual para todo rol y estado del permiso temporal',
    (_nombre, e) => {
      for (const rol of ROLES) {
        for (const [temporal, tieneEnServidor] of ESTADOS) {
          const delFrontend = puedeEditar(usuario(rol, { temporal }), e.operacion, AHORA);
          const delServidor = autorizaElBackend({ esSuperadmin: false, rol, tienePermisoExtra: tieneEnServidor }, e.roles);
          expect(delFrontend, `${rol} / permiso ${temporal}`).toBe(delServidor);
        }
      }
      // El superadmin, con o sin empresa, decide igual.
      expect(puedeEditar(usuario(null, { superadmin: true }), e.operacion, AHORA)).toBe(
        autorizaElBackend({ esSuperadmin: true, rol: null, tienePermisoExtra: false }, e.roles),
      );
      expect(puedeEditar(usuario(null, { superadmin: true, empresaId: null }), e.operacion, AHORA)).toBe(true);
    },
  );
});
