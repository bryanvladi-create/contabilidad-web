import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { API_URL } from './api.config';
import { AuthService } from './auth.service';
import { MENSAJE_SESION_EXPIRADA, MENSAJE_SESION_INVALIDA } from './sesion.util';

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** JWT de prueba (sin firma real) que vence dentro de `segundos` (negativo = ya vencido). */
const jwt = (segundos: number) =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + segundos })}.firma`;

function sembrarSesion(token: string) {
  sessionStorage.setItem('cg_token', token);
  sessionStorage.setItem('cg_usuario', JSON.stringify({
    id: 'u1', email: 'ana@example.test', nombreCompleto: 'Ana', esSuperadmin: false, rol: 'CONTADOR', empresaId: 'e1',
    permisosExtra: { vigente: false, expiraEn: null },
  }));
  sessionStorage.setItem('cg_empresas', '[]');
}
const haySesionGuardada = () =>
  ['cg_token', 'cg_usuario', 'cg_empresas'].some((k) => sessionStorage.getItem(k) !== null);

describe('AuthService — sesión, avisos y cierre', () => {
  let auth: AuthService;
  let http: HttpTestingController;
  let navegar: ReturnType<typeof vi.spyOn>;

  function montar() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  }

  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    http?.verify();
    sessionStorage.clear();
  });

  describe('vigencia del token', () => {
    it('sesionVigente y tokenExpirado distinguen vigente, vencido, ilegible y ausente', () => {
      sembrarSesion(jwt(600));
      montar();
      expect(auth.sesionVigente()).toBe(true);
      expect(auth.tokenExpirado()).toBe(false);
    });

    it('un token vencido no es vigente y se reporta como expirado', () => {
      sembrarSesion(jwt(-60));
      montar();
      expect(auth.sesionVigente()).toBe(false);
      expect(auth.tokenExpirado()).toBe(true);
    });

    it('un token ilegible no es vigente pero tampoco se reporta como expirado', () => {
      sembrarSesion('no-es-un-jwt');
      montar();
      expect(auth.sesionVigente()).toBe(false);
      expect(auth.tokenExpirado()).toBe(false);
    });

    it('sin token no es vigente ni expirado', () => {
      montar();
      expect(auth.sesionVigente()).toBe(false);
      expect(auth.tokenExpirado()).toBe(false);
    });
  });

  describe('A3 — cambio de contraseña', () => {
    const MENSAJE = 'Contraseña actualizada. Todas tus sesiones fueron revocadas; inicia sesión nuevamente';

    it('cierra la sesión local, conserva la confirmación del servidor como aviso de éxito y lleva al login', () => {
      sembrarSesion(jwt(600));
      montar();
      auth.cambiarPassword('vieja-123', 'nueva-12345').subscribe();
      const req = http.expectOne(`${API_URL}/auth/cambiar-password`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ passwordActual: 'vieja-123', passwordNueva: 'nueva-12345' });
      req.flush({ mensaje: MENSAJE });

      expect(haySesionGuardada()).toBe(false);
      expect(auth.getToken()).toBeNull();
      expect(auth.avisoSesion()).toEqual({ tipo: 'exito', motivo: 'password-cambiada', mensaje: MENSAJE });
      expect(navegar).toHaveBeenCalledWith(['/login'], {});
    });

    it('si el servidor no envía mensaje, usa el texto estándar de confirmación', () => {
      sembrarSesion(jwt(600));
      montar();
      auth.cambiarPassword('a', 'b').subscribe();
      http.expectOne(`${API_URL}/auth/cambiar-password`).flush({});
      expect(auth.avisoSesion()?.mensaje).toBe(MENSAJE);
    });

    it('con la contraseña actual incorrecta (400) la sesión NO se cierra y no hay aviso', () => {
      sembrarSesion(jwt(600));
      montar();
      let error: HttpErrorResponse | null = null;
      auth.cambiarPassword('mala', 'nueva-12345').subscribe({ error: (e: HttpErrorResponse) => (error = e) });
      http.expectOne(`${API_URL}/auth/cambiar-password`)
        .flush({ message: 'La contraseña actual no es correcta', statusCode: 400 }, { status: 400, statusText: 'Bad Request' });

      expect(error!.status).toBe(400);
      expect(auth.getToken()).not.toBeNull();
      expect(auth.avisoSesion()).toBeNull();
      expect(navegar).not.toHaveBeenCalled();
    });
  });

  describe('A2 — cierre de todas las sesiones', () => {
    it('usa POST /auth/cerrar-sesiones, limpia la sesión local y deja la confirmación para el login', () => {
      sembrarSesion(jwt(600));
      montar();
      auth.cerrarTodasLasSesiones().subscribe();
      const req = http.expectOne(`${API_URL}/auth/cerrar-sesiones`);
      expect(req.request.method).toBe('POST');
      req.flush({ mensaje: 'Todas tus sesiones fueron cerradas' });

      expect(haySesionGuardada()).toBe(false);
      expect(auth.avisoSesion()).toEqual({
        tipo: 'exito',
        motivo: 'sesiones-cerradas',
        mensaje: 'Todas tus sesiones fueron cerradas. Inicia sesión nuevamente.',
      });
      expect(navegar).toHaveBeenCalledWith(['/login'], {});
    });

    it('si el servidor falla (500) la sesión local se conserva', () => {
      sembrarSesion(jwt(600));
      montar();
      let error: HttpErrorResponse | null = null;
      auth.cerrarTodasLasSesiones().subscribe({ error: (e: HttpErrorResponse) => (error = e) });
      http.expectOne(`${API_URL}/auth/cerrar-sesiones`).flush({ message: 'Error interno' }, { status: 500, statusText: 'Server Error' });

      expect(error!.status).toBe(500);
      expect(auth.getToken()).not.toBeNull();
      expect(auth.avisoSesion()).toBeNull();
      expect(navegar).not.toHaveBeenCalled();
    });
  });

  describe('cerrarSesionConAviso y logout', () => {
    it('envía la ruta de retorno interna como parámetro «retorno»', () => {
      sembrarSesion(jwt(600));
      montar();
      auth.cerrarSesionConAviso({ tipo: 'advertencia', motivo: 'sesion-revocada', mensaje: 'x' }, '/asientos?id=5');
      expect(navegar).toHaveBeenCalledWith(['/login'], { queryParams: { retorno: '/asientos?id=5' } });
      expect(auth.avisoSesion()?.motivo).toBe('sesion-revocada');
      expect(haySesionGuardada()).toBe(false);
    });

    it.each([['https://evil.example/x'], ['//evil.example'], ['/login'], ['/'], [null], [undefined]])(
      'no envía retorno para %j',
      (retorno) => {
        montar();
        auth.cerrarSesionConAviso({ tipo: 'advertencia', motivo: 'otro', mensaje: 'x' }, retorno as string | null | undefined);
        expect(navegar).toHaveBeenCalledWith(['/login'], {});
      },
    );

    it('la salida voluntaria (logout) limpia sesión y aviso, y no usa ruta de retorno', () => {
      sembrarSesion(jwt(600));
      montar();
      const irA = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      auth.avisoSesion.set({ tipo: 'advertencia', motivo: 'otro', mensaje: 'viejo' });
      auth.logout();
      expect(auth.avisoSesion()).toBeNull();
      expect(haySesionGuardada()).toBe(false);
      expect(irA).toHaveBeenCalledWith('/login');
    });
  });

  describe('limpiarSesionNoVigente (lo usa el guard)', () => {
    it('token vencido → aviso de sesión expirada', () => {
      sembrarSesion(jwt(-60));
      montar();
      auth.limpiarSesionNoVigente();
      expect(auth.avisoSesion()).toEqual({ tipo: 'advertencia', motivo: 'expirada', mensaje: MENSAJE_SESION_EXPIRADA });
      expect(haySesionGuardada()).toBe(false);
    });

    it('token ilegible → aviso de sesión no válida', () => {
      sembrarSesion('basura');
      montar();
      auth.limpiarSesionNoVigente();
      expect(auth.avisoSesion()).toEqual({ tipo: 'advertencia', motivo: 'sesion-invalida', mensaje: MENSAJE_SESION_INVALIDA });
    });

    it('sin sesión previa (primera visita) → sin aviso', () => {
      montar();
      auth.limpiarSesionNoVigente();
      expect(auth.avisoSesion()).toBeNull();
    });
  });
});
