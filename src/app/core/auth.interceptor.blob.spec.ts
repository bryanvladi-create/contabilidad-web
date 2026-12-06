import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { API_URL } from './api.config';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';

@Component({ standalone: true, template: '' })
class Vacia {}

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (segundos: number) =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + segundos })}.firma`;
const USUARIO = {
  id: 'u1', email: 'ana@example.test', nombreCompleto: 'Ana', esSuperadmin: false, rol: 'CONTADOR', empresaId: 'e1',
  permisosExtra: { vigente: false, expiraEn: null },
};
const URL_PDF = `${API_URL}/reportes/libro-mayor.pdf`;
const jsonBlob = (o: object) => new Blob([JSON.stringify(o)], { type: 'application/json' });

describe('authInterceptor — errores de descargas Blob', () => {
  let auth: AuthService;
  let cliente: HttpClient;
  let ctrl: HttpTestingController;

  async function montar() {
    sessionStorage.setItem('cg_token', jwt(600));
    sessionStorage.setItem('cg_usuario', JSON.stringify(USUARIO));
    sessionStorage.setItem('cg_empresas', '[]');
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
    await router.navigateByUrl('/asientos');
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
  }

  /** Descarga como Blob y responde con un error; espera a que el interceptor termine de leer el cuerpo. */
  async function fallarDescarga(cuerpo: Blob, status: number): Promise<HttpErrorResponse> {
    const resultado = new Promise<HttpErrorResponse>((resolve) =>
      cliente.get(URL_PDF, { responseType: 'blob' }).subscribe({ error: (e: HttpErrorResponse) => resolve(e) }),
    );
    ctrl.expectOne(URL_PDF).flush(cuerpo, { status, statusText: `HTTP ${status}` });
    return resultado;
  }

  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    ctrl?.verify();
    sessionStorage.clear();
  });

  it('un 400 de una descarga conserva el mensaje del servidor (antes quedaba como Blob sin message)', async () => {
    await montar();
    const error = await fallarDescarga(jsonBlob({ statusCode: 400, message: 'desde debe ser una fecha real YYYY-MM-DD' }), 400);
    expect(error.status).toBe(400);
    expect(error.error.message).toBe('desde debe ser una fecha real YYYY-MM-DD');
  });

  it('un 401 de sesión revocada en una descarga cierra la sesión con el motivo real, no como «expirada»', async () => {
    await montar();
    const error = await fallarDescarga(jsonBlob({ statusCode: 401, message: 'Tu sesión fue revocada. Inicia sesión nuevamente' }), 401);
    expect(error.status).toBe(401);
    expect(auth.getToken()).toBeNull();
    expect(auth.avisoSesion()?.motivo).toBe('sesion-revocada');
    expect(auth.avisoSesion()?.mensaje).toBe('Tu sesión fue revocada. Inicia sesión nuevamente');
  });

  it('un cuerpo Blob que no es JSON llega sin cambios y no rompe el flujo', async () => {
    await montar();
    const original = new Blob(['<html>Bad gateway</html>'], { type: 'text/html' });
    const error = await fallarDescarga(original, 502);
    expect(error.status).toBe(502);
    expect(error.error).toBeInstanceOf(Blob);
  });

  it('un error JSON normal (no Blob) se entrega igual que antes', async () => {
    await montar();
    let recibido: HttpErrorResponse | null = null;
    cliente.get(`${API_URL}/plan-cuentas`).subscribe({ error: (e: HttpErrorResponse) => (recibido = e) });
    ctrl.expectOne(`${API_URL}/plan-cuentas`).flush({ message: 'Tu rol no tiene permiso para realizar esta operación' }, { status: 403, statusText: 'Forbidden' });
    expect((recibido as HttpErrorResponse | null)?.error.message).toBe('Tu rol no tiene permiso para realizar esta operación');
  });
});
