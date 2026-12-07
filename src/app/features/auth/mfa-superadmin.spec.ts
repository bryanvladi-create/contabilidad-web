import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { API_URL } from '../../core/api.config';
import { authInterceptor } from '../../core/auth.interceptor';
import { LoginComponent } from './login.component';
import { SegundoFactorComponent } from '../mi-perfil/segundo-factor.component';

const usuario = { id: 'super', email: 'admin@example.test', nombreCompleto: 'QA', esSuperadmin: true };
const token = 'token-de-prueba';
const codigo = '123456';

beforeEach(() => {
  sessionStorage.clear();
  TestBed.configureTestingModule({
    providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([])],
  });
});

afterEach(() => {
  TestBed.inject(HttpTestingController).verify();
  sessionStorage.clear();
});

it('pide el código después de verificar credenciales y solo guarda la sesión tras validarlo', () => {
  vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const f = TestBed.createComponent(LoginComponent);
  const comp = f.componentInstance;
  const http = TestBed.inject(HttpTestingController);
  f.detectChanges();

  comp.form.patchValue({ email: usuario.email, password: 'password-de-prueba' });
  comp.enviar();
  const solicitud = http.expectOne(`${API_URL}/auth/login`);
  expect(solicitud.request.body.codigoMfa).toBeUndefined();
  solicitud.flush({ code: 'MFA_REQUERIDO' }, { status: 401, statusText: 'Unauthorized' });
  f.detectChanges();
  expect(f.nativeElement.querySelector('#codigo-mfa')).not.toBeNull();
  expect(sessionStorage.getItem('cg_token')).toBeNull();

  comp.form.controls.codigoMfa.setValue(codigo);
  comp.enviar();
  const verificacion = http.expectOne(`${API_URL}/auth/login`);
  expect(verificacion.request.body.codigoMfa).toBe(codigo);
  verificacion.flush({ access_token: token, usuario, empresas: [] });
  expect(sessionStorage.getItem('cg_token')).toBe(token);
  expect(comp.form.controls.codigoMfa.value).toBe('');
});

it('muestra la clave de alta temporalmente y cierra la sesión tras confirmar el segundo factor', () => {
  sessionStorage.setItem('cg_token', token);
  sessionStorage.setItem('cg_usuario', JSON.stringify(usuario));
  vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const f = TestBed.createComponent(SegundoFactorComponent);
  const comp = f.componentInstance;
  const http = TestBed.inject(HttpTestingController);
  f.detectChanges();
  http.expectOne(`${API_URL}/auth/mfa`).flush({ disponible: true, activo: false });

  comp.formPassword.controls.password.setValue('password-de-prueba');
  comp.preparar();
  const preparacion = http.expectOne(`${API_URL}/auth/mfa/preparar`);
  expect(preparacion.request.body).toEqual({ passwordActual: 'password-de-prueba' });
  preparacion.flush({ configuracion: 'sobre-de-prueba', claveConfiguracion: 'CLAVEDEPRUEBA', venceEn: '2099-01-01T00:00:00Z' });
  f.detectChanges();
  expect(f.nativeElement.textContent).toContain('CLAVEDEPRUEBA');
  expect(comp.formPassword.controls.password.value).toBe('');

  comp.formCodigo.controls.codigo.setValue(codigo);
  comp.activar();
  const activacion = http.expectOne(`${API_URL}/auth/mfa/activar`);
  expect(activacion.request.body).toEqual({ configuracion: 'sobre-de-prueba', codigoMfa: codigo });
  activacion.flush({ mensaje: 'Segundo factor activo' });
  f.detectChanges();
  expect(sessionStorage.getItem('cg_token')).toBeNull();
  expect(f.nativeElement.textContent).not.toContain('CLAVEDEPRUEBA');
});
