import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { API_URL } from '../../core/api.config';
import { authInterceptor } from '../../core/auth.interceptor';
import { AuthService } from '../../core/auth.service';
import { LoginComponent } from './login.component';

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (segundos: number) =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + segundos })}.firma`;
const USUARIO = {
  id: 'u1', email: 'ana@example.test', nombreCompleto: 'Ana', esSuperadmin: false, rol: 'CONTADOR', empresaId: 'e1',
  permisosExtra: { vigente: false, expiraEn: null },
};

describe('LoginComponent — avisos de sesión y ruta de retorno', () => {
  let f: ComponentFixture<LoginComponent>;
  let auth: AuthService;
  let http: HttpTestingController;
  let irA: ReturnType<typeof vi.spyOn>;

  function montar(retorno: string | null = null) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(retorno ? { retorno } : {}) } } },
      ],
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    irA = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    f = TestBed.createComponent(LoginComponent);
    f.detectChanges();
  }

  const el = () => f.nativeElement as HTMLElement;
  const aviso = () => el().querySelector('[data-testid="aviso-sesion"]');
  const textoError = () => el().querySelector('.bg-red-50')?.textContent?.trim() ?? null;

  function intentar(email = 'ana@example.test', password = 'clave-123') {
    f.componentInstance.form.setValue({ email, password, codigoMfa: '' });
    f.componentInstance.enviar();
  }
  const responderLogin = (cuerpo: object, status = 200) =>
    http.expectOne(`${API_URL}/auth/login`).flush(cuerpo, { status, statusText: `HTTP ${status}` });

  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    http?.verify();
    sessionStorage.clear();
  });

  describe('1. Credenciales incorrectas', () => {
    it('muestra el error del servidor, no deja aviso de sesión ni navega', () => {
      montar();
      intentar('ana@example.test', 'mala');
      responderLogin({ message: 'Credenciales inválidas', statusCode: 401 }, 401);
      f.detectChanges();

      expect(textoError()).toBe('Credenciales inválidas');
      expect(aviso()).toBeNull();
      expect(auth.avisoSesion()).toBeNull();
      expect(auth.getToken()).toBeNull();
      expect(irA).not.toHaveBeenCalled();
    });

    it('con un token viejo guardado, el 401 del login no se confunde con una sesión revocada', () => {
      sessionStorage.setItem('cg_token', jwt(600));
      montar();
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      intentar('ana@example.test', 'mala');
      responderLogin({ message: 'Credenciales inválidas' }, 401);
      f.detectChanges();

      expect(textoError()).toBe('Credenciales inválidas');
      expect(auth.avisoSesion()).toBeNull();
      expect(navegar).not.toHaveBeenCalled();
    });

    it('si ya había un aviso de sesión, se mantiene visible junto al error de credenciales', () => {
      montar();
      auth.avisoSesion.set({ tipo: 'advertencia', motivo: 'expirada', mensaje: 'Tu sesión expiró. Inicia sesión nuevamente.' });
      f.detectChanges();
      intentar('ana@example.test', 'mala');
      responderLogin({ message: 'Credenciales inválidas' }, 401);
      f.detectChanges();

      expect(textoError()).toBe('Credenciales inválidas');
      expect(aviso()?.textContent).toContain('Tu sesión expiró');
    });
  });

  describe('avisos de sesión', () => {
    it('advertencia (sesión cerrada sin que el usuario lo pidiera): título y mensaje del servidor', () => {
      montar();
      auth.avisoSesion.set({ tipo: 'advertencia', motivo: 'sesion-revocada', mensaje: 'Tu sesión fue revocada. Inicia sesión nuevamente' });
      f.detectChanges();
      const a = aviso()!;
      expect(a.getAttribute('role')).toBe('alert');
      expect(a.textContent).toContain('Tu sesión se cerró');
      expect(a.textContent).toContain('Tu sesión fue revocada. Inicia sesión nuevamente');
    });

    it('éxito (cambio de contraseña o cierre de sesiones): muestra la confirmación del servidor', () => {
      montar();
      auth.avisoSesion.set({ tipo: 'exito', motivo: 'password-cambiada', mensaje: 'Contraseña actualizada. Todas tus sesiones fueron revocadas; inicia sesión nuevamente' });
      f.detectChanges();
      const a = aviso()!;
      expect(a.getAttribute('role')).toBe('status');
      expect(a.textContent).toContain('Contraseña actualizada');
      expect(a.textContent).not.toContain('Tu sesión se cerró');
    });

    it('sin aviso no se muestra ningún banner', () => {
      montar();
      expect(aviso()).toBeNull();
    });
  });

  describe('6. Ruta de retorno tras iniciar sesión', () => {
    const SESION = () => ({ access_token: jwt(600), usuario: USUARIO, empresas: [] });

    it('vuelve a la ruta interna que se estaba usando y descarta el aviso', () => {
      montar('/asientos?id=5');
      auth.avisoSesion.set({ tipo: 'advertencia', motivo: 'expirada', mensaje: 'x' });
      intentar();
      responderLogin(SESION());
      expect(irA).toHaveBeenCalledWith('/asientos?id=5');
      expect(auth.avisoSesion()).toBeNull();
      expect(auth.getToken()).not.toBeNull();
    });

    it('sin ruta de retorno va al inicio', () => {
      montar();
      intentar();
      responderLogin(SESION());
      expect(irA).toHaveBeenCalledWith('/');
    });

    it.each([['https://evil.example/robo'], ['//evil.example'], ['/\\evil.example'], ['javascript:alert(1)'], ['/login']])(
      'ignora el retorno no interno o no válido %j',
      (retorno) => {
        montar(retorno);
        intentar();
        responderLogin(SESION());
        expect(irA).toHaveBeenCalledWith('/');
      },
    );
  });

  describe('5. Errores de red y límite de intentos', () => {
    it('429: muestra el mensaje legible, sin aviso de sesión', () => {
      montar();
      intentar();
      responderLogin({ message: 'ThrottlerException: Too Many Requests' }, 429);
      f.detectChanges();
      expect(textoError()).toBe('Demasiadas solicitudes. Espera un momento antes de volver a intentar.');
      expect(auth.avisoSesion()).toBeNull();
      expect(irA).not.toHaveBeenCalled();
    });

    it('sin conexión con el servidor: mensaje de conexión', () => {
      montar();
      intentar();
      http.expectOne(`${API_URL}/auth/login`).error(new ProgressEvent('error'), { status: 0 });
      f.detectChanges();
      expect(textoError()).toContain('No se pudo conectar con el servidor');
    });
  });
});
