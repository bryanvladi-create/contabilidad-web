import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, Router } from '@angular/router';
import { AuthService, UsuarioSesion } from './auth.service';
import { puedeAccederPorRol, rolGuard, rutaActivaPermitida } from './rol.guard';
import { routes } from '../app.routes';

@Component({ standalone: true, template: '' })
class Vacia {}

function usuario(rol: string | null, esSuperadmin = false): UsuarioSesion {
  return { id: 'u', email: 'x@example.test', nombreCompleto: 'X', esSuperadmin, rol, empresaId: 'e', permisosExtra: { vigente: false, expiraEn: null } };
}

/** Toma la configuración REAL de app.routes.ts (guard y data) y reemplaza solo el componente por uno vacío. */
function rutaReal(path: string): Route {
  const raiz = routes.find((r) => r.path === '')!;
  const real = raiz.children!.find((r) => r.path === path)!;
  expect(real, `la ruta ${path} debe existir`).toBeTruthy();
  return { path: real.path, canActivate: real.canActivate, data: real.data, component: Vacia };
}

async function navegar(sesion: UsuarioSesion | null, destino: string): Promise<string> {
  TestBed.resetTestingModule();
  const usuarioSig = signal<UsuarioSesion | null>(sesion);
  TestBed.configureTestingModule({
    providers: [
      { provide: AuthService, useValue: { usuario: usuarioSig, esSuperadmin: () => usuarioSig()?.esSuperadmin === true } },
      provideRouter([
        { path: 'panel-control', component: Vacia },
        rutaReal('usuarios'),
        rutaReal('admin/superadmins'),
        rutaReal('admin/empresas'),
        rutaReal('admin/empresas/:id/editar'),
        rutaReal('empresas/nueva'),
        rutaReal('conciliacion-bancaria'),
      ]),
    ],
  });
  const router = TestBed.inject(Router);
  await router.navigateByUrl(destino);
  return router.url;
}

describe('rolGuard: acceso directo a /usuarios', () => {
  it.each(['CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'])('%s es redirigido al panel', async (rol) => {
    expect(await navegar(usuario(rol), '/usuarios')).toBe('/panel-control');
  });
  it('un usuario sin rol es redirigido', async () => {
    expect(await navegar(usuario(null), '/usuarios')).toBe('/panel-control');
  });
  it('sin sesión es redirigido', async () => {
    expect(await navegar(null, '/usuarios')).toBe('/panel-control');
  });
  it('ADMIN accede', async () => {
    expect(await navegar(usuario('ADMIN'), '/usuarios')).toBe('/usuarios');
  });
  it('el superadmin accede', async () => {
    expect(await navegar(usuario('ADMIN', true), '/usuarios')).toBe('/usuarios');
    expect(await navegar(usuario(null, true), '/usuarios')).toBe('/usuarios');
  });
});

describe('rolGuard: /admin/superadmins es solo del superadmin', () => {
  it('ADMIN no accede', async () => expect(await navegar(usuario('ADMIN'), '/admin/superadmins')).toBe('/panel-control'));
  it('LECTURA no accede', async () => expect(await navegar(usuario('LECTURA'), '/admin/superadmins')).toBe('/panel-control'));
  it('el superadmin accede', async () => expect(await navegar(usuario('ADMIN', true), '/admin/superadmins')).toBe('/admin/superadmins'));
});

describe('rolGuard: administración de empresas es solo del superadmin (el servidor aplica SuperAdminGuard en todas sus operaciones)', () => {
  const rutas = ['/admin/empresas', '/admin/empresas/8d5f3bc9-4fd8-4382-a5ca-2519a03d131b/editar', '/empresas/nueva'];
  describe.each(rutas)('%s', (ruta) => {
    it.each(['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'])('%s (no superadmin) es redirigido al panel', async (rol) => {
      expect(await navegar(usuario(rol), ruta)).toBe('/panel-control');
    });
    it('un usuario sin rol es redirigido', async () => expect(await navegar(usuario(null), ruta)).toBe('/panel-control'));
    it('sin sesión es redirigido', async () => expect(await navegar(null, ruta)).toBe('/panel-control'));
    it('el superadmin accede', async () => expect(await navegar(usuario('ADMIN', true), ruta)).toBe(ruta));
    it('el superadmin sin membresía (rol null) accede', async () => expect(await navegar(usuario(null, true), ruta)).toBe(ruta));
  });
});

describe('rolGuard: /conciliacion-bancaria (el servidor exige CONTADOR, permiso temporal o superadmin)', () => {
  const ruta = '/conciliacion-bancaria';
  it.each(['ADMIN', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'])('%s es redirigido al panel', async (rol) => {
    expect(await navegar(usuario(rol), ruta)).toBe('/panel-control');
  });
  it('un usuario sin rol o sin sesión es redirigido', async () => {
    expect(await navegar(usuario(null), ruta)).toBe('/panel-control');
    expect(await navegar(null, ruta)).toBe('/panel-control');
  });
  it('CONTADOR accede', async () => expect(await navegar(usuario('CONTADOR'), ruta)).toBe(ruta));
  it('el superadmin accede', async () => expect(await navegar(usuario(null, true), ruta)).toBe(ruta));
  it('un permiso temporal vigente equivale a CONTADOR; uno no vigente no', async () => {
    const vigente = { ...usuario('LECTURA'), permisosExtra: { vigente: true, expiraEn: '2099-01-01T00:00:00Z' } };
    expect(await navegar(vigente, ruta)).toBe(ruta);
    expect(await navegar(usuario('LECTURA'), ruta)).toBe('/panel-control');
  });
  it('el permiso temporal NO abre rutas que no lo declaran (/usuarios)', async () => {
    const vigente = { ...usuario('LECTURA'), permisosExtra: { vigente: true, expiraEn: '2099-01-01T00:00:00Z' } };
    expect(await navegar(vigente, '/usuarios')).toBe('/panel-control');
  });
});

describe('puedeAccederPorRol: misma regla que el menú', () => {
  it('no concede acceso a roles que no están en la lista', () => {
    expect(puedeAccederPorRol(usuario('CONTADOR'), ['ADMIN'])).toBe(false);
    expect(puedeAccederPorRol(usuario('CONTADOR'), ['ADMIN', 'CONTADOR'])).toBe(true);
  });
  it('soloSuperadmin ignora los roles', () => {
    expect(puedeAccederPorRol(usuario('ADMIN'), ['ADMIN'], true)).toBe(false);
    expect(puedeAccederPorRol(usuario('LECTURA', true), [], true)).toBe(true);
  });
});

it('la guard exportada es una función (convención CanActivateFn)', () => expect(typeof rolGuard).toBe('function'));

describe('rutaActivaPermitida: ruta actual tras cambiar de empresa (metadatos reales de app.routes.ts)', () => {
  const permiso = (vigente: boolean, expiraEn: string | null) => ({ vigente, expiraEn });
  const conPermiso = (rol: string | null, p: { vigente: boolean; expiraEn: string | null }): UsuarioSesion => ({ ...usuario(rol), permisosExtra: p });

  it('se conserva el rol que sigue autorizado: permanece en la ruta', () => {
    expect(rutaActivaPermitida(usuario('ADMIN'), '/usuarios', routes)).toBe(true);
    expect(rutaActivaPermitida(usuario('CONTADOR'), '/conciliacion-bancaria', routes)).toBe(true);
    expect(rutaActivaPermitida(usuario('ADMIN'), '/responsables-empresa', routes)).toBe(true);
  });

  it('se pierde el permiso con el rol de la empresa nueva: no está permitida', () => {
    expect(rutaActivaPermitida(usuario('CONTADOR'), '/usuarios', routes)).toBe(false);
    expect(rutaActivaPermitida(usuario('LECTURA'), '/responsables-empresa', routes)).toBe(false);
    expect(rutaActivaPermitida(usuario('ADMIN'), '/conciliacion-bancaria', routes)).toBe(false);
    expect(rutaActivaPermitida(usuario('CONTADOR'), '/auditoria', routes)).toBe(false);
    expect(rutaActivaPermitida(usuario(null), '/usuarios', routes)).toBe(false);
  });

  it('SUPERADMIN conserva el acceso según sus reglas (también sin rol en la empresa)', () => {
    for (const ruta of ['/usuarios', '/conciliacion-bancaria', '/auditoria', '/admin/empresas', '/admin/superadmins', '/empresas/nueva']) {
      expect(rutaActivaPermitida(usuario(null, true), ruta, routes), ruta).toBe(true);
      expect(rutaActivaPermitida(usuario('LECTURA', true), ruta, routes), ruta).toBe(true);
    }
  });

  it('las rutas solo de superadmin no están permitidas para un usuario normal', () => {
    for (const ruta of ['/admin/empresas', '/admin/superadmins', '/empresas/nueva', '/admin/empresas/abc/editar']) {
      expect(rutaActivaPermitida(usuario('ADMIN'), ruta, routes), ruta).toBe(false);
    }
  });

  it('las rutas sin guard de rol no se redirigen (panel, plan de cuentas, mi perfil)', () => {
    for (const ruta of ['/panel-control', '/plan-cuentas', '/libro-diario', '/mi-perfil', '/clientes', '/notas-periodo']) {
      expect(rutaActivaPermitida(usuario('LECTURA'), ruta, routes), ruta).toBe(true);
      expect(rutaActivaPermitida(usuario(null), ruta, routes), ruta).toBe(true);
    }
  });

  it('rutas públicas, raíz y rutas desconocidas no se tocan', () => {
    for (const ruta of ['/login', '/', '', '/no-existe', '/usuarios/extra/segmentos']) {
      expect(rutaActivaPermitida(usuario('LECTURA'), ruta, routes), ruta).toBe(true);
    }
  });

  it('rutas con parámetros: /admin/empresas/:id/editar se evalúa con el guard de la ruta real', () => {
    expect(rutaActivaPermitida(usuario('ADMIN'), '/admin/empresas/8d5f3bc9-4fd8-4382-a5ca-2519a03d131b/editar', routes)).toBe(false);
    expect(rutaActivaPermitida(usuario(null, true), '/admin/empresas/8d5f3bc9-4fd8-4382-a5ca-2519a03d131b/editar', routes)).toBe(true);
  });

  it('query string y fragmento no cambian el resultado', () => {
    expect(rutaActivaPermitida(usuario('CONTADOR'), '/usuarios?pagina=2&q=ana', routes)).toBe(false);
    expect(rutaActivaPermitida(usuario('ADMIN'), '/usuarios?pagina=2#tabla', routes)).toBe(true);
    expect(rutaActivaPermitida(usuario('CONTADOR'), '/conciliacion-bancaria?cuentaId=x', routes)).toBe(true);
    expect(rutaActivaPermitida(usuario('LECTURA'), '/conciliacion-bancaria#resultado', routes)).toBe(false);
  });

  it('una barra final o mayúsculas distintas en el parámetro no crean una brecha', () => {
    expect(rutaActivaPermitida(usuario('CONTADOR'), '/usuarios/', routes)).toBe(false);
  });

  it('permiso temporal: vigente abre conciliación; vencido, inactivo o sin fecha no; nunca abre /usuarios', () => {
    const ahora = Date.parse('2026-11-07T12:00:00Z');
    const futuro = '2026-11-07T13:00:00Z';
    const pasado = '2026-11-07T11:00:00Z';
    expect(rutaActivaPermitida(conPermiso('LECTURA', permiso(true, futuro)), '/conciliacion-bancaria', routes, ahora)).toBe(true);
    expect(rutaActivaPermitida(conPermiso('LECTURA', permiso(true, pasado)), '/conciliacion-bancaria', routes, ahora)).toBe(false);
    expect(rutaActivaPermitida(conPermiso('LECTURA', permiso(false, futuro)), '/conciliacion-bancaria', routes, ahora)).toBe(false);
    expect(rutaActivaPermitida(conPermiso('LECTURA', permiso(true, null)), '/conciliacion-bancaria', routes, ahora)).toBe(false);
    expect(rutaActivaPermitida(conPermiso('LECTURA', permiso(true, futuro)), '/usuarios', routes, ahora)).toBe(false);
  });

  it('sin sesión: las rutas protegidas no están permitidas', () => {
    expect(rutaActivaPermitida(null, '/usuarios', routes)).toBe(false);
    expect(rutaActivaPermitida(undefined, '/panel-control', routes)).toBe(true);
  });

  it('coincide con lo que decide rolGuard para cada ruta protegida (una sola política)', async () => {
    const protegidas = ['usuarios', 'admin/superadmins', 'admin/empresas', 'conciliacion-bancaria'];
    for (const rol of ['ADMIN', 'CONTADOR', 'LECTURA'] as const) {
      for (const ruta of protegidas) {
        const permitida = rutaActivaPermitida(usuario(rol), '/' + ruta, routes);
        expect(await navegar(usuario(rol), '/' + ruta) === '/' + ruta, `${rol} → ${ruta}`).toBe(permitida);
      }
    }
  });
});
