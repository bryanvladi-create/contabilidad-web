import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Route, Router, Routes, provideRouter } from '@angular/router';
import { routes } from './app.routes';

@Component({ standalone: true, template: '' })
class Vacia {}

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (segundos: number) =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + segundos })}.firma`;

type Temporal = 'ninguno' | 'vigente' | 'vencido';
interface Perfil {
  rol: string | null;
  superadmin?: boolean;
  empresaId?: string | null;
  temporal?: Temporal;
}

function permisosExtra(temporal: Temporal) {
  const minuto = 60_000;
  if (temporal === 'vigente') return { vigente: true, expiraEn: new Date(Date.now() + 30 * minuto).toISOString() };
  // La sesión dice «vigente» (foto de cuando se inició) pero la fecha ya pasó.
  if (temporal === 'vencido') return { vigente: true, expiraEn: new Date(Date.now() - minuto).toISOString() };
  return { vigente: false, expiraEn: null };
}

function sembrarSesion(p: Perfil, token = jwt(600)) {
  sessionStorage.setItem('cg_token', token);
  sessionStorage.setItem('cg_usuario', JSON.stringify({
    id: 'u1', email: 'x@example.test', nombreCompleto: 'X', esSuperadmin: p.superadmin === true, rol: p.rol,
    empresaId: p.empresaId === undefined ? 'e1' : p.empresaId, permisosExtra: permisosExtra(p.temporal ?? 'ninguno'),
  }));
  sessionStorage.setItem('cg_empresas', '[]');
}

/**
 * Usa la configuración REAL de app.routes.ts: el authGuard de la ruta raíz y el guard/data de cada ruta hija.
 * Solo reemplaza los componentes por uno vacío.
 */
function configuracion(rutas: string[]): Routes {
  const raiz = routes.find((r) => r.path === '')!;
  const hija = (path: string): Route => {
    const real = raiz.children!.find((r) => r.path === path)!;
    expect(real, `la ruta ${path} debe existir`).toBeTruthy();
    return { path: real.path, canActivate: real.canActivate, data: real.data, component: Vacia };
  };
  return [
    { path: '', canActivate: raiz.canActivate, children: [{ path: 'panel-control', component: Vacia }, ...rutas.map(hija)] },
    { path: 'login', component: Vacia },
  ];
}

const RUTAS = ['auditoria', 'conciliacion-bancaria', 'periodos-contables', 'usuarios', 'mi-perfil', 'admin/empresas', 'empresas/nueva'];

async function navegar(perfil: Perfil | null, destino: string, token?: string): Promise<string> {
  sessionStorage.clear();
  if (perfil) sembrarSesion(perfil, token);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter(configuracion(RUTAS))],
  });
  const router = TestBed.inject(Router);
  await router.navigateByUrl(destino);
  return router.url;
}

describe('Acceso directo por URL — rutas reales, authGuard y rolGuard', () => {
  afterEach(() => sessionStorage.clear());

  describe('A5 · /auditoria (consulta: ADMIN y auditores; el menú ya la ocultaba, ahora la ruta también está protegida)', () => {
    it.each([['ADMIN'], ['AUDITOR'], ['AUDITOR_INTERNO'], ['AUDITOR_EXTERNO']])('%s accede', async (rol) => {
      expect(await navegar({ rol }, '/auditoria')).toBe('/auditoria');
    });

    it.each([['CONTADOR'], ['LECTURA']])('%s es redirigido al panel de control', async (rol) => {
      expect(await navegar({ rol }, '/auditoria')).toBe('/panel-control');
    });

    it('un permiso temporal de edición vigente NO abre la auditoría (el servidor no lo admite en GET /audit-logs)', async () => {
      expect(await navegar({ rol: 'LECTURA', temporal: 'vigente' }, '/auditoria')).toBe('/panel-control');
    });

    it('un auditor con permiso temporal sigue accediendo por su propio rol', async () => {
      expect(await navegar({ rol: 'AUDITOR_INTERNO', temporal: 'vigente' }, '/auditoria')).toBe('/auditoria');
    });

    it('SUPERADMIN con empresa accede', async () => {
      expect(await navegar({ rol: null, superadmin: true }, '/auditoria')).toBe('/auditoria');
    });

    it('SUPERADMIN sin empresa no entra: va a la administración de empresas', async () => {
      expect(await navegar({ rol: null, superadmin: true, empresaId: null }, '/auditoria')).toBe('/admin/empresas');
    });

    it('sin sesión va al login conservando la ruta de retorno', async () => {
      const url = await navegar(null, '/auditoria');
      expect(url).toMatch(/^\/login\?retorno=%2Fauditoria$/);
    });

    it('con el token vencido va al login conservando la ruta de retorno', async () => {
      const url = await navegar({ rol: 'ADMIN' }, '/auditoria', jwt(-60));
      expect(url).toBe('/login?retorno=%2Fauditoria');
    });
  });

  describe('/periodos-contables (consulta autorizada para LECTURA)', () => {
    it.each([['ADMIN'], ['CONTADOR'], ['AUDITOR'], ['AUDITOR_INTERNO'], ['AUDITOR_EXTERNO'], ['LECTURA']])(
      '%s puede abrir la consulta de períodos',
      async (rol) => {
        expect(await navegar({ rol }, '/periodos-contables')).toBe('/periodos-contables');
      },
    );

    it('SUPERADMIN con empresa puede consultar períodos', async () => {
      expect(await navegar({ rol: null, superadmin: true }, '/periodos-contables')).toBe('/periodos-contables');
    });

    it('un rol no incluido en GET /periodos es redirigido al panel', async () => {
      expect(await navegar({ rol: 'ROL_NO_AUTORIZADO' }, '/periodos-contables')).toBe('/panel-control');
    });

    it('SUPERADMIN sin empresa es enviado a administración', async () => {
      expect(await navegar({ rol: null, superadmin: true, empresaId: null }, '/periodos-contables')).toBe('/admin/empresas');
    });

    it('sin sesión va al login conservando la ruta de retorno', async () => {
      const url = await navegar(null, '/periodos-contables');
      expect(url).toMatch(/^\/login\?retorno=%2Fperiodos-contables$/);
    });
  });

  describe('/conciliacion-bancaria (CONTADOR o permiso temporal vigente)', () => {
    it.each([['CONTADOR', 'ninguno'], ['LECTURA', 'vigente'], ['AUDITOR', 'vigente'], ['AUDITOR_EXTERNO', 'vigente']] as Array<[string, Temporal]>)(
      '%s con permiso %s accede',
      async (rol, temporal) => {
        expect(await navegar({ rol, temporal }, '/conciliacion-bancaria')).toBe('/conciliacion-bancaria');
      },
    );

    it.each([['ADMIN', 'ninguno'], ['LECTURA', 'ninguno'], ['AUDITOR', 'ninguno'], ['LECTURA', 'vencido'], ['AUDITOR_INTERNO', 'vencido']] as Array<[string, Temporal]>)(
      '%s con permiso %s es redirigido al panel',
      async (rol, temporal) => {
        expect(await navegar({ rol, temporal }, '/conciliacion-bancaria')).toBe('/panel-control');
      },
    );

    it('SUPERADMIN con empresa accede; sin empresa va a la administración', async () => {
      expect(await navegar({ rol: null, superadmin: true }, '/conciliacion-bancaria')).toBe('/conciliacion-bancaria');
      expect(await navegar({ rol: null, superadmin: true, empresaId: null }, '/conciliacion-bancaria')).toBe('/admin/empresas');
    });
  });

  describe('SUPERADMIN sin empresa: solo administración, perfil y creación de empresa', () => {
    const sinEmpresa: Perfil = { rol: null, superadmin: true, empresaId: null };

    it.each([['/admin/empresas'], ['/mi-perfil'], ['/empresas/nueva']])('accede a %s', async (ruta) => {
      expect(await navegar(sinEmpresa, ruta)).toBe(ruta);
    });

    it.each([['/usuarios'], ['/auditoria'], ['/conciliacion-bancaria'], ['/periodos-contables'], ['/panel-control']])('%s lo envía a /admin/empresas', async (ruta) => {
      expect(await navegar(sinEmpresa, ruta)).toBe('/admin/empresas');
    });
  });

  describe('SUPERADMIN con empresa: acceso global', () => {
    it.each([['/auditoria'], ['/usuarios'], ['/conciliacion-bancaria'], ['/admin/empresas'], ['/empresas/nueva'], ['/mi-perfil']])('accede a %s', async (ruta) => {
      expect(await navegar({ rol: null, superadmin: true }, ruta)).toBe(ruta);
    });
  });

  describe('Rutas de administración: un rol de empresa no entra', () => {
    it.each([['ADMIN'], ['CONTADOR'], ['AUDITOR'], ['LECTURA']])('%s no accede a /admin/empresas', async (rol) => {
      expect(await navegar({ rol }, '/admin/empresas')).toBe('/panel-control');
    });
    it('el perfil es accesible para cualquier rol', async () => {
      for (const rol of ['ADMIN', 'CONTADOR', 'AUDITOR', 'LECTURA']) {
        expect(await navegar({ rol }, '/mi-perfil')).toBe('/mi-perfil');
      }
    });
  });
});
