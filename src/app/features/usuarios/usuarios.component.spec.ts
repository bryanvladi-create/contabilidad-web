import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_URL } from '../../core/api.config';
import { authInterceptor } from '../../core/auth.interceptor';
import { UsuariosComponent, passwordTemporalValida } from './usuarios.component';
import { UsuarioDeEmpresa } from './usuarios.service';

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (segundos: number) =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + segundos })}.firma`;

/** Sesión de un ADMIN de la empresa «e1»: es quien puede crear usuarios y resetear contraseñas. */
function sembrarSesionAdmin() {
  sessionStorage.setItem('cg_token', jwt(3600));
  sessionStorage.setItem('cg_usuario', JSON.stringify({
    id: 'u1', email: 'admin@example.test', nombreCompleto: 'Admin', esSuperadmin: false, rol: 'ADMIN', empresaId: 'e1',
    permisosExtra: { vigente: false, expiraEn: null },
  }));
  sessionStorage.setItem('cg_empresas', '[]');
}

/** Usuario de la lista al que se le resetea la contraseña (un CONTADOR, gestionable por el ADMIN). */
const USUARIO_LISTA: UsuarioDeEmpresa = {
  usuarioId: 'u2', empresaId: 'e1', rol: 'CONTADOR', activo: true, creadoEn: '2026-01-01T00:00:00.000Z',
  usuario: { id: 'u2', email: 'contador@example.test', nombreCompleto: 'Carla Contadora', activo: true, creadoEn: '2026-01-01T00:00:00.000Z', esSuperadmin: false },
  permisosExtra: { permiteEdicionExtra: false, vigente: false, expiraEn: null, otorgadoPor: null, otorgadoEn: null },
};

const URL_LISTA = `${API_URL}/empresas/e1/usuarios`;
const URL_EMPRESA = `${API_URL}/empresas/mia`;
const URL_CREAR = `${API_URL}/empresas/e1/usuarios/crear`;
const URL_RESET = `${API_URL}/empresas/e1/usuarios/u2/reset-password`;

const EMOJI = '😀'; // 2 unidades UTF-16 y 4 bytes UTF-8
const PASSWORD_VALIDA = 'Clave-Temporal-2026'; // 19 caracteres, 19 bytes

describe('UsuariosComponent — contraseña temporal (H2: 8–72 caracteres y 72 bytes UTF-8)', () => {
  let f: ComponentFixture<UsuariosComponent>;
  let http: HttpTestingController;

  const el = () => f.nativeElement as HTMLElement;
  const texto = () => el().textContent ?? '';

  /** Monta la pantalla y responde las dos cargas iniciales (lista de usuarios y empresa). */
  async function montar() {
    sembrarSesionAdmin();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    f = TestBed.createComponent(UsuariosComponent);
    f.detectChanges();
    http.expectOne(URL_LISTA).flush([USUARIO_LISTA]);
    http.expectOne(URL_EMPRESA).flush({ emailContacto: null, representanteLegalNombre: null });
    await asentar();
  }

  async function asentar() {
    await f.whenStable();
    f.detectChanges();
  }

  /** Botón por su texto exacto (distingue «+ Crear usuario» del botón «Crear usuario» del modal). */
  function boton(t: string): HTMLButtonElement {
    const b = Array.from(el().querySelectorAll('button')).find((x) => (x.textContent ?? '').trim() === t);
    expect(b, `debe existir el botón «${t}»`).toBeTruthy();
    return b as HTMLButtonElement;
  }

  function campo(selector: string): HTMLInputElement {
    const i = el().querySelector(selector);
    expect(i, `debe existir el campo ${selector}`).toBeTruthy();
    return i as HTMLInputElement;
  }

  async function escribir(selector: string, valor: string) {
    const i = campo(selector);
    i.value = valor;
    i.dispatchEvent(new Event('input'));
    await asentar();
  }

  async function clic(b: HTMLButtonElement) {
    b.click();
    await asentar();
  }

  // Los dos modales usan el mismo placeholder; nunca están abiertos a la vez.
  const PASSWORD = 'input[placeholder="Mínimo 8 caracteres"]';

  /** Abre «Crear usuario nuevo» desde el botón real de la pantalla y completa email y nombre válidos. */
  async function abrirCrear(opciones: { email?: string; nombre?: string } = {}) {
    await clic(boton('+ Crear usuario'));
    expect(texto()).toContain('Crear usuario nuevo');
    await escribir('input[type="email"]', opciones.email ?? 'nuevo@example.test');
    await escribir('input[placeholder="Juan Pérez"]', opciones.nombre ?? 'Nuevo Usuario');
  }

  /** Abre «Resetear contraseña» desde el botón «Resetear pass» de la fila del usuario. */
  async function abrirReset() {
    await clic(boton('Resetear pass'));
    expect(texto()).toContain('Nueva contraseña temporal');
  }

  /** Ninguna solicitud HTTP pendiente de ningún método: nada salió hacia el servidor. */
  const sinSolicitudes = () => http.expectNone(() => true);

  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    http?.verify();
    sessionStorage.clear();
  });

  describe('regla pura passwordTemporalValida (límites exactos)', () => {
    it.each([
      ['7 caracteres ASCII', 'a'.repeat(7), false],
      ['8 caracteres ASCII', 'a'.repeat(8), true],
      ['72 caracteres ASCII', 'a'.repeat(72), true],
      ['73 caracteres ASCII', 'a'.repeat(73), false],
      ['18 emojis = 72 bytes', EMOJI.repeat(18), true],
      ['19 emojis = 76 bytes', EMOJI.repeat(19), false],
      ['40 emojis = 160 bytes', EMOJI.repeat(40), false],
      ['37 «ñ» = 37 caracteres pero 74 bytes', 'ñ'.repeat(37), false],
      ['36 «ñ» = 72 bytes', 'ñ'.repeat(36), true],
    ])('%s → %s', (_nombre, valor, esperado) => {
      expect(passwordTemporalValida(valor)).toBe(esperado);
    });
  });

  describe('Crear usuario', () => {
    it('1. contraseña de 73 caracteres ASCII: botón deshabilitado, ni el clic ni el método envían nada', async () => {
      await montar();
      await abrirCrear();
      await escribir(PASSWORD, 'a'.repeat(73));

      const crear = boton('Crear usuario');
      expect(crear.disabled).toBe(true);
      await clic(crear);
      f.componentInstance.confirmarCrear();
      await asentar();

      sinSolicitudes();
      expect(texto()).toContain('Crear usuario nuevo'); // el modal sigue abierto
    });

    it('2. contraseña de 40 emojis (160 bytes UTF-8): rechazada y sin solicitudes HTTP', async () => {
      await montar();
      await abrirCrear();
      await escribir(PASSWORD, EMOJI.repeat(40));

      const crear = boton('Crear usuario');
      expect(crear.disabled).toBe(true);
      await clic(crear);
      f.componentInstance.confirmarCrear();
      await asentar();

      sinSolicitudes();
    });

    it('2b. 20 emojis (40 caracteres, 80 bytes): pasa el límite de caracteres pero se rechaza por bytes', async () => {
      await montar();
      await abrirCrear();
      const valor = EMOJI.repeat(20);
      expect(valor.length).toBeGreaterThanOrEqual(8);
      expect(valor.length).toBeLessThanOrEqual(72);
      await escribir(PASSWORD, valor);

      expect(boton('Crear usuario').disabled).toBe(true);
      f.componentInstance.confirmarCrear();
      sinSolicitudes();
    });

    it('3. contraseña válida: habilita el botón y envía POST /crear con el cuerpo esperado', async () => {
      await montar();
      await abrirCrear();
      await escribir(PASSWORD, PASSWORD_VALIDA);

      const crear = boton('Crear usuario');
      expect(crear.disabled).toBe(false);
      await clic(crear);

      const req = http.expectOne(URL_CREAR);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({
        email: 'nuevo@example.test',
        nombreCompleto: 'Nuevo Usuario',
        passwordTemporal: PASSWORD_VALIDA,
        rol: 'ADMIN',
      });
      req.flush({ mensaje: 'Usuario creado correctamente', usuario: {}, membresia: {} });

      // Tras crear, la pantalla recarga la lista y cierra el modal con el mensaje de éxito.
      http.expectOne(URL_LISTA).flush([USUARIO_LISTA]);
      await asentar();
      expect(texto()).not.toContain('Crear usuario nuevo');
      expect(texto()).toContain('Usuario creado correctamente');
    });

    it('3b. límites válidos: exactamente 8 caracteres, 72 caracteres y 18 emojis (72 bytes) se aceptan', async () => {
      for (const valor of ['a'.repeat(8), 'a'.repeat(72), EMOJI.repeat(18)]) {
        TestBed.resetTestingModule();
        sessionStorage.clear();
        await montar();
        await abrirCrear();
        await escribir(PASSWORD, valor);
        expect(boton('Crear usuario').disabled, `debe aceptar «${valor.slice(0, 10)}…»`).toBe(false);
        http.verify();
      }
    });

    describe('las demás validaciones del formulario siguen funcionando', () => {
      it('contraseña vacía o de 7 caracteres: rechazada', async () => {
        await montar();
        await abrirCrear();
        expect(boton('Crear usuario').disabled).toBe(true); // vacía
        await escribir(PASSWORD, 'a'.repeat(7));
        expect(boton('Crear usuario').disabled).toBe(true);
        f.componentInstance.confirmarCrear();
        sinSolicitudes();
      });

      it('email sin «@» con contraseña válida: rechazado', async () => {
        await montar();
        await abrirCrear({ email: 'sin-arroba' });
        await escribir(PASSWORD, PASSWORD_VALIDA);
        expect(boton('Crear usuario').disabled).toBe(true);
        f.componentInstance.confirmarCrear();
        sinSolicitudes();
      });

      it('nombre de menos de 3 caracteres (también con solo espacios) con contraseña válida: rechazado', async () => {
        await montar();
        await abrirCrear({ nombre: 'Al' });
        await escribir(PASSWORD, PASSWORD_VALIDA);
        expect(boton('Crear usuario').disabled).toBe(true);
        await escribir('input[placeholder="Juan Pérez"]', '    ');
        expect(boton('Crear usuario').disabled).toBe(true);
        f.componentInstance.confirmarCrear();
        sinSolicitudes();
      });

      it('si el servidor responde 400, el modal sigue abierto y muestra el mensaje del servidor', async () => {
        await montar();
        await abrirCrear();
        await escribir(PASSWORD, PASSWORD_VALIDA);
        await clic(boton('Crear usuario'));
        http.expectOne(URL_CREAR).flush({ statusCode: 400, message: 'El email ya existe' }, { status: 400, statusText: 'Bad Request' });
        await asentar();
        expect(texto()).toContain('Crear usuario nuevo');
        expect(texto()).toContain('El email ya existe');
        sinSolicitudes();
      });

      it('Cancelar cierra el modal sin enviar nada', async () => {
        await montar();
        await abrirCrear();
        await escribir(PASSWORD, PASSWORD_VALIDA);
        await clic(boton('Cancelar'));
        expect(texto()).not.toContain('Crear usuario nuevo');
        sinSolicitudes();
      });
    });
  });

  describe('Restablecer contraseña', () => {
    it('4. contraseña de 73 caracteres ASCII: botón deshabilitado, ni el clic ni el método envían nada', async () => {
      await montar();
      await abrirReset();
      await escribir(PASSWORD, 'a'.repeat(73));

      const resetear = boton('Resetear contraseña');
      expect(resetear.disabled).toBe(true);
      await clic(resetear);
      f.componentInstance.confirmarReset();
      await asentar();

      sinSolicitudes();
      expect(texto()).toContain('Nueva contraseña temporal'); // el modal sigue abierto
    });

    it('5. contraseña de 40 emojis (160 bytes UTF-8): rechazada y sin solicitudes HTTP', async () => {
      await montar();
      await abrirReset();
      await escribir(PASSWORD, EMOJI.repeat(40));

      const resetear = boton('Resetear contraseña');
      expect(resetear.disabled).toBe(true);
      await clic(resetear);
      f.componentInstance.confirmarReset();
      await asentar();

      sinSolicitudes();
    });

    it('5b. 20 emojis (40 caracteres, 80 bytes): pasa el límite de caracteres pero se rechaza por bytes', async () => {
      await montar();
      await abrirReset();
      await escribir(PASSWORD, EMOJI.repeat(20));

      expect(boton('Resetear contraseña').disabled).toBe(true);
      f.componentInstance.confirmarReset();
      sinSolicitudes();
    });

    it('6. contraseña válida: habilita el botón y envía POST /reset-password con la contraseña', async () => {
      await montar();
      await abrirReset();
      await escribir(PASSWORD, PASSWORD_VALIDA);

      const resetear = boton('Resetear contraseña');
      expect(resetear.disabled).toBe(false);
      await clic(resetear);

      const req = http.expectOne(URL_RESET);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ passwordTemporal: PASSWORD_VALIDA });
      req.flush({ mensaje: 'Contraseña restablecida' });
      await asentar();

      expect(texto()).not.toContain('Nueva contraseña temporal'); // el modal se cierra
      expect(texto()).toContain('Contraseña restablecida');
      sinSolicitudes();
    });

    it('6b. límites válidos: exactamente 8 caracteres, 72 caracteres y 18 emojis (72 bytes) se aceptan', async () => {
      for (const valor of ['a'.repeat(8), 'a'.repeat(72), EMOJI.repeat(18)]) {
        TestBed.resetTestingModule();
        sessionStorage.clear();
        await montar();
        await abrirReset();
        await escribir(PASSWORD, valor);
        expect(boton('Resetear contraseña').disabled, `debe aceptar «${valor.slice(0, 10)}…»`).toBe(false);
        http.verify();
      }
    });

    describe('las demás validaciones del flujo siguen funcionando', () => {
      it('contraseña vacía o de 7 caracteres: rechazada', async () => {
        await montar();
        await abrirReset();
        expect(boton('Resetear contraseña').disabled).toBe(true); // vacía
        await escribir(PASSWORD, 'a'.repeat(7));
        expect(boton('Resetear contraseña').disabled).toBe(true);
        f.componentInstance.confirmarReset();
        sinSolicitudes();
      });

      it('si el servidor responde 400, el modal sigue abierto y muestra el mensaje del servidor', async () => {
        await montar();
        await abrirReset();
        await escribir(PASSWORD, PASSWORD_VALIDA);
        await clic(boton('Resetear contraseña'));
        http.expectOne(URL_RESET).flush({ statusCode: 400, message: 'passwordTemporal no puede superar 72 bytes UTF-8' }, { status: 400, statusText: 'Bad Request' });
        await asentar();
        expect(texto()).toContain('Nueva contraseña temporal');
        expect(texto()).toContain('passwordTemporal no puede superar 72 bytes UTF-8');
      });

      it('Cancelar cierra el modal sin enviar nada', async () => {
        await montar();
        await abrirReset();
        await escribir(PASSWORD, PASSWORD_VALIDA);
        await clic(boton('Cancelar'));
        expect(texto()).not.toContain('Nueva contraseña temporal');
        sinSolicitudes();
      });
    });
  });
});
