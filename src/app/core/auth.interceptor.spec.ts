import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { API_URL } from './api.config';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';
import { MENSAJE_SESION_EXPIRADA, MENSAJE_SESION_INVALIDA } from './sesion.util';

@Component({ standalone: true, template: '' })
class Vacia {}

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (segundos: number, sub = 'u1') =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, exp: Math.floor(Date.now() / 1000) + segundos })}.firma`;

const USUARIO = {
  id: 'u1', email: 'ana@example.test', nombreCompleto: 'Ana', esSuperadmin: false, rol: 'CONTADOR', empresaId: 'e1',
  permisosExtra: { vigente: false, expiraEn: null },
};
function sembrarSesion(token: string) {
  sessionStorage.setItem('cg_token', token);
  sessionStorage.setItem('cg_usuario', JSON.stringify(USUARIO));
  sessionStorage.setItem('cg_empresas', '[]');
}

describe('authInterceptor — 401, sesión y 429', () => {
  let auth: AuthService;
  let cliente: HttpClient;
  let ctrl: HttpTestingController;
  let navegar: ReturnType<typeof vi.spyOn>;

  /** `urlActual`: ruta del router cuando ocurre el error (se usa como ruta de retorno). */
  async function montar(urlActual = '/asientos?id=5') {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(),
        provideRouter([{ path: 'asientos', component: Vacia }, { path: 'login', component: Vacia }]),
      ],
    });
    auth = TestBed.inject(AuthService);
    cliente = TestBed.inject(HttpClient);
    ctrl = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    await router.navigateByUrl(urlActual);
    navegar = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  }

  /** Lanza un GET protegido y lo responde con el error indicado. Devuelve el error que recibe quien llamó. */
  function fallar(cuerpo: object | string | null, status: number, url = `${API_URL}/plan-cuentas`): HttpErrorResponse | null {
    let error: HttpErrorResponse | null = null;
    cliente.get(url).subscribe({ error: (e: HttpErrorResponse) => (error = e) });
    ctrl.expectOne(url).flush(cuerpo, { status, statusText: `HTTP ${status}` });
    return error;
  }

  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    ctrl?.verify();
    sessionStorage.clear();
  });

  it('agrega el token a las peticiones de la API, pero no a otras URL', async () => {
    const token = jwt(600);
    sembrarSesion(token);
    await montar();
    cliente.get(`${API_URL}/plan-cuentas`).subscribe();
    cliente.get('https://otro.example/dato').subscribe();
    expect(ctrl.expectOne(`${API_URL}/plan-cuentas`).request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    expect(ctrl.expectOne('https://otro.example/dato').request.headers.has('Authorization')).toBe(false);
  });

  it('no adjunta el token a otro puerto del mismo servidor', async () => {
    sembrarSesion(jwt(600));
    await montar();
    const otraUrl = 'http://localhost:30001/plan-cuentas';
    cliente.get(otraUrl).subscribe();
    expect(ctrl.expectOne(otraUrl).request.headers.has('Authorization')).toBe(false);
  });

  describe('1. Credenciales incorrectas en el login', () => {
    it('reconoce el endpoint de login incluso cuando incluye parámetros de consulta', async () => {
      const token = jwt(600);
      sembrarSesion(token);
      await montar('/login');
      fallar({ message: 'Credenciales inválidas' }, 401, `${API_URL}/auth/login?origen=web`);
      expect(auth.getToken()).toBe(token);
      expect(navegar).not.toHaveBeenCalled();
    });
    it('el 401 del login NO cierra sesión, no deja aviso y el error llega al componente', async () => {
      await montar('/login');
      const error = fallar({ message: 'Credenciales inválidas', statusCode: 401 }, 401, `${API_URL}/auth/login`);
      expect(error!.status).toBe(401);
      expect(error!.error.message).toBe('Credenciales inválidas');
      expect(auth.avisoSesion()).toBeNull();
      expect(navegar).not.toHaveBeenCalled();
    });

    it('aunque haya un token viejo guardado, el 401 del login no se trata como sesión revocada', async () => {
      const token = jwt(600);
      sembrarSesion(token);
      await montar('/login');
      fallar({ message: 'Credenciales inválidas' }, 401, `${API_URL}/auth/login`);
      expect(auth.getToken()).toBe(token);
      expect(auth.avisoSesion()).toBeNull();
      expect(navegar).not.toHaveBeenCalled();
    });
  });

  describe('2. Sesión expirada', () => {
    it('«Unauthorized» genérico con el token local vencido → aviso de expiración, sesión cerrada y ruta de retorno', async () => {
      sembrarSesion(jwt(-120));
      await montar('/asientos?id=5');
      const error = fallar({ statusCode: 401, message: 'Unauthorized' }, 401);
      expect(error!.status).toBe(401);
      expect(auth.getToken()).toBeNull();
      expect(sessionStorage.getItem('cg_token')).toBeNull();
      expect(auth.avisoSesion()).toEqual({ tipo: 'advertencia', motivo: 'expirada', mensaje: MENSAJE_SESION_EXPIRADA });
      expect(navegar).toHaveBeenCalledWith(['/login'], { queryParams: { retorno: '/asientos?id=5' } });
    });

    it('«Unauthorized» con el token local aún vigente → sesión no válida (no se afirma que expiró)', async () => {
      sembrarSesion(jwt(600));
      await montar();
      fallar({ message: 'Unauthorized' }, 401);
      expect(auth.avisoSesion()).toEqual({ tipo: 'advertencia', motivo: 'sesion-invalida', mensaje: MENSAJE_SESION_INVALIDA });
    });
  });

  describe('3. Sesión revocada', () => {
    it('conserva el mensaje exacto del servidor y el motivo', async () => {
      sembrarSesion(jwt(600));
      await montar();
      fallar({ message: 'Tu sesión fue revocada. Inicia sesión nuevamente' }, 401);
      expect(auth.avisoSesion()).toEqual({
        tipo: 'advertencia', motivo: 'sesion-revocada', mensaje: 'Tu sesión fue revocada. Inicia sesión nuevamente',
      });
      expect(auth.getToken()).toBeNull();
      expect(navegar).toHaveBeenCalledWith(['/login'], { queryParams: { retorno: '/asientos?id=5' } });
    });

    it('también al cerrar sesiones desde otra pestaña («Tu sesión ya fue revocada»)', async () => {
      sembrarSesion(jwt(600));
      await montar();
      fallar({ message: 'Tu sesión ya fue revocada' }, 401, `${API_URL}/auth/cerrar-sesiones`);
      expect(auth.avisoSesion()).toEqual({ tipo: 'advertencia', motivo: 'sesion-revocada', mensaje: 'Tu sesión ya fue revocada' });
    });
  });

  describe('4. Acceso a empresa revocado y otras pérdidas de acceso', () => {
    it.each([
      ['Tu acceso a esta empresa fue revocado', 'acceso-empresa-revocado'],
      ['La empresa de esta sesión está inactiva o ya no existe. Inicia sesión nuevamente', 'empresa-inactiva'],
      ['La sesión no tiene una empresa autorizada', 'sin-empresa-autorizada'],
      ['Las credenciales cambiaron durante la operación. Inicia sesión nuevamente', 'credenciales-cambiadas'],
      ['Sesión inválida', 'sesion-invalida'],
    ])('«%s» → %s con el texto del servidor', async (mensaje, motivo) => {
      sembrarSesion(jwt(600));
      await montar();
      fallar({ message: mensaje }, 401);
      expect(auth.avisoSesion()).toEqual({ tipo: 'advertencia', motivo, mensaje });
      expect(auth.getToken()).toBeNull();
      expect(navegar).toHaveBeenCalledTimes(1);
    });
  });

  describe('5. Error 429', () => {
    it('conserva un mensaje legible, mantiene el estado 429 y NO cierra la sesión', async () => {
      const token = jwt(600);
      sembrarSesion(token);
      await montar();
      const error = fallar({ statusCode: 429, message: 'ThrottlerException: Too Many Requests' }, 429);
      expect(error!.status).toBe(429);
      expect(error!.error).toEqual({
        message: 'Demasiadas solicitudes. Espera un momento antes de volver a intentar.', statusCode: 429,
      });
      expect(auth.getToken()).toBe(token);
      expect(auth.avisoSesion()).toBeNull();
      expect(navegar).not.toHaveBeenCalled();
    });

    it('en el login también conserva el mensaje legible y no deja aviso', async () => {
      await montar('/login');
      const error = fallar({ message: 'ThrottlerException: Too Many Requests' }, 429, `${API_URL}/auth/login`);
      expect(error!.error.message).toBe('Demasiadas solicitudes. Espera un momento antes de volver a intentar.');
      expect(auth.avisoSesion()).toBeNull();
    });
  });

  describe('Condiciones que no deben cerrar la sesión', () => {
    it('un 403 (sin permiso) no cierra la sesión', async () => {
      const token = jwt(600);
      sembrarSesion(token);
      await montar();
      fallar({ message: 'Tu rol no tiene permiso para realizar esta operación' }, 403);
      expect(auth.getToken()).toBe(token);
      expect(navegar).not.toHaveBeenCalled();
    });

    it('un 401 de una URL que no es de la API no cierra la sesión', async () => {
      const token = jwt(600);
      sembrarSesion(token);
      await montar();
      fallar({ message: 'no autorizado' }, 401, 'https://otro.example/dato');
      expect(auth.getToken()).toBe(token);
      expect(navegar).not.toHaveBeenCalled();
    });

    it('la respuesta tardía de una sesión anterior no cierra la sesión recién iniciada', async () => {
      const tokenViejo = jwt(600, 'u-viejo');
      sembrarSesion(tokenViejo);
      await montar();
      let errorViejo: HttpErrorResponse | null = null;
      cliente.get(`${API_URL}/plan-cuentas`).subscribe({ error: (e: HttpErrorResponse) => (errorViejo = e) });
      const pendiente = ctrl.expectOne(`${API_URL}/plan-cuentas`);

      // Mientras tanto el usuario inicia sesión de nuevo y queda un token distinto.
      const tokenNuevo = jwt(900, 'u-nuevo');
      auth.login('ana@example.test', 'clave-123').subscribe();
      ctrl.expectOne(`${API_URL}/auth/login`).flush({ access_token: tokenNuevo, usuario: USUARIO, empresas: [] });

      pendiente.flush({ message: 'Tu sesión fue revocada. Inicia sesión nuevamente' }, { status: 401, statusText: 'Unauthorized' });
      expect(errorViejo!.status).toBe(401);
      expect(auth.getToken()).toBe(tokenNuevo);
      expect(auth.avisoSesion()).toBeNull();
      expect(navegar).not.toHaveBeenCalled();
    });

    it('varias respuestas 401 simultáneas cierran la sesión una sola vez y conservan el primer motivo', async () => {
      sembrarSesion(jwt(600));
      await montar();
      cliente.get(`${API_URL}/a`).subscribe({ error: () => {} });
      cliente.get(`${API_URL}/b`).subscribe({ error: () => {} });
      ctrl.expectOne(`${API_URL}/a`).flush({ message: 'Tu sesión fue revocada. Inicia sesión nuevamente' }, { status: 401, statusText: 'Unauthorized' });
      ctrl.expectOne(`${API_URL}/b`).flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
      expect(navegar).toHaveBeenCalledTimes(1);
      expect(auth.avisoSesion()?.motivo).toBe('sesion-revocada');
    });
  });

  describe('6. Ruta de retorno al cerrarse la sesión', () => {
    it('se conserva la ruta con su consulta', async () => {
      sembrarSesion(jwt(600));
      await montar('/asientos?id=5');
      fallar({ message: 'Tu sesión fue revocada. Inicia sesión nuevamente' }, 401);
      expect(navegar).toHaveBeenCalledWith(['/login'], { queryParams: { retorno: '/asientos?id=5' } });
    });

    it('si el usuario ya estaba en /login no se guarda retorno', async () => {
      sembrarSesion(jwt(600));
      await montar('/login');
      fallar({ message: 'Unauthorized' }, 401);
      expect(navegar).toHaveBeenCalledWith(['/login'], {});
    });
  });
});
