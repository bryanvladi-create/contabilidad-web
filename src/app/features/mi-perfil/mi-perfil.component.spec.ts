import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { API_URL } from '../../core/api.config';
import { authInterceptor } from '../../core/auth.interceptor';
import { AuthService } from '../../core/auth.service';
import { LoginComponent } from '../auth/login.component';
import { MiPerfilComponent } from './mi-perfil.component';

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (segundos: number) =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + segundos })}.firma`;

function sembrarSesion() {
  sessionStorage.setItem('cg_token', jwt(600));
  sessionStorage.setItem('cg_usuario', JSON.stringify({
    id: 'u1', email: 'ana@example.test', nombreCompleto: 'Ana Pérez', esSuperadmin: false, rol: 'CONTADOR', empresaId: 'e1',
    permisosExtra: { vigente: false, expiraEn: null },
  }));
  sessionStorage.setItem('cg_empresas', '[]');
}
const hayToken = () => sessionStorage.getItem('cg_token') !== null;

describe('MiPerfilComponent — sesiones y cambio de contraseña', () => {
  let f: ComponentFixture<MiPerfilComponent>;
  let auth: AuthService;
  let http: HttpTestingController;
  let navegar: ReturnType<typeof vi.spyOn>;

  function montar() {
    sembrarSesion();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([])],
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    f = TestBed.createComponent(MiPerfilComponent);
    f.detectChanges();
    http.expectOne(`${API_URL}/auth/mfa`).flush({ disponible: false, activo: false });
  }

  const el = () => f.nativeElement as HTMLElement;
  const texto = () => el().textContent ?? '';
  const boton = (t: string) =>
    Array.from(el().querySelectorAll('button')).find((b) => (b.textContent ?? '').includes(t)) as HTMLButtonElement | undefined;
  async function clic(t: string) {
    const b = boton(t);
    expect(b, `debe existir el botón «${t}»`).toBeTruthy();
    b!.click();
    await f.whenStable();
    f.detectChanges();
  }

  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    http?.verify();
    sessionStorage.clear();
  });

  describe('7. Cierre de todas las sesiones (A2)', () => {
    it('ofrece la opción y NO hace nada hasta que se confirma', async () => {
      montar();
      expect(texto()).toContain('Sesiones');
      expect(boton('Cerrar todas mis sesiones')).toBeTruthy();
      expect(el().querySelector('[role="alertdialog"]')).toBeNull();
      await clic('Cerrar todas mis sesiones');
      expect(texto()).toContain('¿Confirmas que quieres cerrar todas tus sesiones?');
      http.expectNone(`${API_URL}/auth/cerrar-sesiones`);
      expect(hayToken()).toBe(true);
    });

    it('Cancelar cierra la confirmación sin llamar al backend ni tocar la sesión', async () => {
      montar();
      await clic('Cerrar todas mis sesiones');
      await clic('Cancelar');
      expect(el().querySelector('[role="alertdialog"]')).toBeNull();
      expect(boton('Cerrar todas mis sesiones')).toBeTruthy();
      http.expectNone(`${API_URL}/auth/cerrar-sesiones`);
      expect(hayToken()).toBe(true);
      expect(navegar).not.toHaveBeenCalled();
    });

    it('al confirmar usa POST /auth/cerrar-sesiones, limpia la sesión local y lleva al login con la confirmación', async () => {
      montar();
      await clic('Cerrar todas mis sesiones');
      await clic('Sí, cerrar todas');
      const req = http.expectOne(`${API_URL}/auth/cerrar-sesiones`);
      expect(req.request.method).toBe('POST');
      expect(req.request.headers.get('Authorization')).toMatch(/^Bearer /);
      req.flush({ mensaje: 'Todas tus sesiones fueron cerradas' });

      expect(hayToken()).toBe(false);
      expect(auth.getToken()).toBeNull();
      expect(auth.avisoSesion()).toEqual({
        tipo: 'exito', motivo: 'sesiones-cerradas', mensaje: 'Todas tus sesiones fueron cerradas. Inicia sesión nuevamente.',
      });
      expect(navegar).toHaveBeenCalledWith(['/login'], {});
    });

    it('la confirmación se ve en el login tras cerrar las sesiones', async () => {
      montar();
      await clic('Cerrar todas mis sesiones');
      await clic('Sí, cerrar todas');
      http.expectOne(`${API_URL}/auth/cerrar-sesiones`).flush({ mensaje: 'Todas tus sesiones fueron cerradas' });

      const login = TestBed.createComponent(LoginComponent);
      login.detectChanges();
      const aviso = (login.nativeElement as HTMLElement).querySelector('[data-testid="aviso-sesion"]');
      expect(aviso?.textContent).toContain('Todas tus sesiones fueron cerradas. Inicia sesión nuevamente.');
    });

    it('si el servidor falla, muestra el error, conserva la sesión y permite reintentar', async () => {
      montar();
      await clic('Cerrar todas mis sesiones');
      await clic('Sí, cerrar todas');
      http.expectOne(`${API_URL}/auth/cerrar-sesiones`).flush({ message: 'Error interno del servidor' }, { status: 500, statusText: 'Server Error' });
      f.detectChanges();

      expect(el().querySelector('[role="alert"]')?.textContent).toContain('Error interno del servidor');
      expect(hayToken()).toBe(true);
      expect(navegar).not.toHaveBeenCalled();
      expect(boton('Cerrar todas mis sesiones')).toBeTruthy();
    });

    it('si el servidor responde que la sesión ya estaba revocada (401), el interceptor la cierra con ese motivo', async () => {
      montar();
      await clic('Cerrar todas mis sesiones');
      await clic('Sí, cerrar todas');
      http.expectOne(`${API_URL}/auth/cerrar-sesiones`).flush({ message: 'Tu sesión ya fue revocada' }, { status: 401, statusText: 'Unauthorized' });
      expect(hayToken()).toBe(false);
      expect(auth.avisoSesion()).toEqual({ tipo: 'advertencia', motivo: 'sesion-revocada', mensaje: 'Tu sesión ya fue revocada' });
      expect(navegar).toHaveBeenCalledTimes(1);
    });
  });

  describe('8. Cambio de contraseña (A3)', () => {
    const MENSAJE = 'Contraseña actualizada. Todas tus sesiones fueron revocadas; inicia sesión nuevamente';
    const rellenar = (actual: string, nueva: string, repetida = nueva) =>
      f.componentInstance.form.setValue({ passwordActual: actual, passwordNueva: nueva, passwordNueva2: repetida });

    it('éxito: cierra la sesión local y la confirmación del servidor queda visible en el login', async () => {
      montar();
      rellenar('vieja-123', 'nueva-12345');
      f.componentInstance.guardar();
      const req = http.expectOne(`${API_URL}/auth/cambiar-password`);
      expect(req.request.body).toEqual({ passwordActual: 'vieja-123', passwordNueva: 'nueva-12345' });
      req.flush({ mensaje: MENSAJE });

      expect(hayToken()).toBe(false);
      expect(auth.avisoSesion()).toEqual({ tipo: 'exito', motivo: 'password-cambiada', mensaje: MENSAJE });
      expect(navegar).toHaveBeenCalledWith(['/login'], {});

      const login = TestBed.createComponent(LoginComponent);
      login.detectChanges();
      const aviso = (login.nativeElement as HTMLElement).querySelector('[data-testid="aviso-sesion"]');
      expect(aviso?.getAttribute('role')).toBe('status');
      expect(aviso?.textContent).toContain(MENSAJE);
    });

    it('contraseña actual incorrecta (400): muestra el error y NO cierra la sesión', async () => {
      montar();
      rellenar('mala', 'nueva-12345');
      f.componentInstance.guardar();
      http.expectOne(`${API_URL}/auth/cambiar-password`)
        .flush({ message: 'La contraseña actual no es correcta', statusCode: 400 }, { status: 400, statusText: 'Bad Request' });
      f.detectChanges();

      expect(texto()).toContain('La contraseña actual no es correcta');
      expect(hayToken()).toBe(true);
      expect(auth.avisoSesion()).toBeNull();
      expect(navegar).not.toHaveBeenCalled();
    });

    it('las contraseñas nuevas distintas no llegan al backend', async () => {
      montar();
      rellenar('vieja-123', 'nueva-12345', 'otra-distinta');
      f.componentInstance.guardar();
      f.detectChanges();
      http.expectNone(`${API_URL}/auth/cambiar-password`);
      expect(texto()).toContain('Las contraseñas no coinciden');
      expect(hayToken()).toBe(true);
    });
  });
});
