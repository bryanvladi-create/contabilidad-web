import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { AuthService } from './auth.service';
import { authGuard } from './auth.guard';
import { MENSAJE_SESION_EXPIRADA, MENSAJE_SESION_INVALIDA } from './sesion.util';

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (segundos: number) =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + segundos })}.firma`;

function sembrarSesion(token: string, extra: object = {}) {
  sessionStorage.setItem('cg_token', token);
  sessionStorage.setItem('cg_usuario', JSON.stringify({
    id: 'u1', email: 'ana@example.test', nombreCompleto: 'Ana', esSuperadmin: false, rol: 'CONTADOR', empresaId: 'e1',
    permisosExtra: { vigente: false, expiraEn: null }, ...extra,
  }));
  sessionStorage.setItem('cg_empresas', '[]');
}

describe('authGuard', () => {
  let auth: AuthService;
  let router: Router;

  function montar() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    auth = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
  }
  const ejecutar = (url: string): boolean | UrlTree =>
    TestBed.runInInjectionContext(() => authGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot)) as boolean | UrlTree;
  const destino = (r: boolean | UrlTree) => router.serializeUrl(r as UrlTree);

  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  describe('sesión no vigente', () => {
    it('sin sesión: redirige al login conservando la ruta pedida y sin aviso', () => {
      montar();
      const r = ejecutar('/libro-diario?desde=2026-10-01');
      expect((r as UrlTree).queryParams['retorno']).toBe('/libro-diario?desde=2026-10-01');
      expect(destino(r)).toMatch(/^\/login\?retorno=/);
      expect(auth.avisoSesion()).toBeNull();
    });

    it('token vencido: redirige al login con la ruta de retorno y el aviso de expiración', () => {
      sembrarSesion(jwt(-60));
      montar();
      const r = ejecutar('/asientos');
      expect((r as UrlTree).queryParams['retorno']).toBe('/asientos');
      expect(auth.avisoSesion()).toEqual({ tipo: 'advertencia', motivo: 'expirada', mensaje: MENSAJE_SESION_EXPIRADA });
      expect(sessionStorage.getItem('cg_token')).toBeNull();
    });

    it('token ilegible: aviso de sesión no válida', () => {
      sembrarSesion('basura');
      montar();
      ejecutar('/asientos');
      expect(auth.avisoSesion()).toEqual({ tipo: 'advertencia', motivo: 'sesion-invalida', mensaje: MENSAJE_SESION_INVALIDA });
    });

    it.each([['/'], ['/login'], ['/login?retorno=%2Fasientos']])('no guarda retorno para %s', (url) => {
      montar();
      const r = ejecutar(url);
      expect(destino(r)).toBe('/login');
    });
  });

  describe('sesión vigente (comportamiento existente, sin cambios)', () => {
    it('permite el acceso', () => {
      sembrarSesion(jwt(600));
      montar();
      expect(ejecutar('/asientos')).toBe(true);
      expect(auth.avisoSesion()).toBeNull();
    });

    it('superadmin sin empresa: solo /admin, /mi-perfil y /empresas/nueva; lo demás va a /admin/empresas', () => {
      sembrarSesion(jwt(600), { esSuperadmin: true, rol: null, empresaId: null });
      montar();
      expect(ejecutar('/admin/empresas')).toBe(true);
      expect(ejecutar('/mi-perfil')).toBe(true);
      expect(ejecutar('/empresas/nueva')).toBe(true);
      expect(destino(ejecutar('/asientos'))).toBe('/admin/empresas');
      expect(destino(ejecutar('/panel-control'))).toBe('/admin/empresas');
    });
  });
});
