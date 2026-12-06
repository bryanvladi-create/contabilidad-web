import { Component } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, Router } from '@angular/router';
import { routes } from '../app.routes';
import { API_URL } from '../core/api.config';
import { ShellComponent } from './shell.component';

@Component({ standalone: true, template: '' })
class Vacia {}

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = () => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + 3600 })}.firma`;

/** Misma configuración REAL de rutas (guard y data); solo se sustituye el componente por uno vacío. */
function rutaReal(path: string): Route {
  const real = routes.find((r) => r.path === '')!.children!.find((r) => r.path === path)!;
  expect(real, `la ruta ${path} debe existir`).toBeTruthy();
  return { path: real.path, canActivate: real.canActivate, data: real.data, component: Vacia };
}

const sesion = (rol: string | null, empresaId: string, esSuperadmin = false) => ({
  id: 'u1', email: 'x@example.test', nombreCompleto: 'X', esSuperadmin, rol, empresaId, permisosExtra: { vigente: false, expiraEn: null },
});

async function montar(inicial: ReturnType<typeof sesion>, urlInicial: string) {
  sessionStorage.setItem('cg_token', jwt());
  sessionStorage.setItem('cg_usuario', JSON.stringify(inicial));
  sessionStorage.setItem('cg_empresas', '[]');
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(), provideHttpClientTesting(),
      provideRouter([
        { path: 'panel-control', component: Vacia },
        { path: 'plan-cuentas', component: Vacia },
        { path: 'mi-perfil', component: Vacia },
        rutaReal('usuarios'), rutaReal('conciliacion-bancaria'), rutaReal('admin/empresas'),
      ]),
    ],
  });
  const router = TestBed.inject(Router);
  const fixture = TestBed.createComponent(ShellComponent);
  fixture.detectChanges();
  await router.navigateByUrl(urlInicial);
  return { fixture, router, http: TestBed.inject(HttpTestingController), shell: fixture.componentInstance };
}

/** Simula el cambio del <select> y responde la petición del servidor con la sesión de la empresa nueva. */
async function cambiar(ctx: Awaited<ReturnType<typeof montar>>, empresaId: string, respuesta: ReturnType<typeof sesion> | 'error') {
  const select = { value: empresaId } as HTMLSelectElement;
  ctx.shell.cambiarEmpresa({ target: select } as unknown as Event);
  const req = ctx.http.expectOne(`${API_URL}/auth/cambiar-empresa`);
  if (respuesta === 'error') req.flush({ message: 'x' }, { status: 500, statusText: 'Error' });
  else req.flush({ access_token: jwt(), usuario: respuesta, empresas: [] });
  await ctx.fixture.whenStable();
  return select;
}

describe('Shell.cambiarEmpresa: protección de la ruta activa', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  it('empresa donde se conserva el rol: permanece en la ruta', async () => {
    const ctx = await montar(sesion('ADMIN', 'e1'), '/usuarios');
    expect(ctx.router.url).toBe('/usuarios');
    await cambiar(ctx, 'e2', sesion('ADMIN', 'e2'));
    expect(ctx.router.url).toBe('/usuarios');
  });

  it('empresa donde se pierde el permiso: redirige a /panel-control', async () => {
    const ctx = await montar(sesion('ADMIN', 'e1'), '/usuarios');
    await cambiar(ctx, 'e2', sesion('CONTADOR', 'e2'));
    expect(ctx.router.url).toBe('/panel-control');
    expect(ctx.shell.auth.usuario()?.empresaId).toBe('e2');
  });

  it('pierde el permiso aunque la ruta lleve consulta', async () => {
    const ctx = await montar(sesion('CONTADOR', 'e1'), '/conciliacion-bancaria?cuentaId=abc');
    expect(ctx.router.url).toBe('/conciliacion-bancaria?cuentaId=abc');
    await cambiar(ctx, 'e2', sesion('LECTURA', 'e2'));
    expect(ctx.router.url).toBe('/panel-control');
  });

  it('conserva la ruta con consulta cuando sigue autorizado', async () => {
    const ctx = await montar(sesion('CONTADOR', 'e1'), '/conciliacion-bancaria?cuentaId=abc');
    await cambiar(ctx, 'e2', sesion('CONTADOR', 'e2'));
    expect(ctx.router.url).toBe('/conciliacion-bancaria?cuentaId=abc');
  });

  it('SUPERADMIN conserva el acceso en una ruta de gestión aunque no tenga rol en la empresa nueva', async () => {
    const ctx = await montar(sesion('ADMIN', 'e1', true), '/admin/empresas');
    await cambiar(ctx, 'e2', sesion(null, 'e2', true));
    expect(ctx.router.url).toBe('/admin/empresas');
  });

  it('ruta que no requiere rol (plan de cuentas, mi perfil): no se redirige', async () => {
    for (const url of ['/plan-cuentas', '/mi-perfil']) {
      const ctx = await montar(sesion('ADMIN', 'e1'), url);
      await cambiar(ctx, 'e2', sesion('LECTURA', 'e2'));
      expect(ctx.router.url, url).toBe(url);
    }
  });

  it('cambio fallido: mantiene la conducta actual (mensaje, selector restaurado, misma ruta y misma sesión)', async () => {
    const ctx = await montar(sesion('ADMIN', 'e1'), '/usuarios');
    const select = await cambiar(ctx, 'e2', 'error');
    expect(ctx.shell.errorCambio()).toBe('No se pudo cambiar de empresa');
    expect(select.value).toBe('e1');
    expect(ctx.router.url).toBe('/usuarios');
    expect(ctx.shell.auth.usuario()?.empresaId).toBe('e1');
  });

  it('un cambio exitoso posterior limpia el error y respeta la redirección', async () => {
    const ctx = await montar(sesion('ADMIN', 'e1'), '/usuarios');
    await cambiar(ctx, 'e2', 'error');
    await cambiar(ctx, 'e3', sesion('LECTURA', 'e3'));
    expect(ctx.shell.errorCambio()).toBeNull();
    expect(ctx.router.url).toBe('/panel-control');
  });
});
