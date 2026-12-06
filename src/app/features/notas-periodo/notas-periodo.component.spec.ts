import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { API_URL } from '../../core/api.config';
import { AuthService, UsuarioSesion } from '../../core/auth.service';
import { NotasPeriodoComponent } from './notas-periodo.component';
import { etiquetaPeriodo, validarContenido, validarPeriodo } from './notas-periodo.util';

const URL = `${API_URL}/reportes/notas-periodo`;
const sesion = (rol: string | null, extra: Partial<UsuarioSesion> = {}): UsuarioSesion => ({
  id: 'u', email: 'x@example.test', nombreCompleto: 'X', esSuperadmin: false, rol, empresaId: 'e',
  permisosExtra: { vigente: false, expiraEn: null }, ...extra });
const nota = (id: string, contenido: string) => ({ id, contenido, creadoEn: '2026-10-20T15:30:00.000Z', autor: { id: 'a', nombreCompleto: 'Ana Auditora' } });

describe('utilidades de notas por período', () => {
  it('valida el contenido igual que el servidor (5–2000, recortado)', () => {
    expect(validarContenido('  abc  ')).toMatch(/al menos 5/);
    expect(validarContenido('abcde')).toBeNull();
    expect(validarContenido('x'.repeat(2001))).toMatch(/2000/);
  });
  it('valida el período', () => {
    expect(validarPeriodo({ anio: 1999, tipo: 'mes', mes: 1, semestre: null })).toMatch(/2000 y 2100/);
    expect(validarPeriodo({ anio: 2026, tipo: 'mes', mes: 13, semestre: null })).toMatch(/mes/);
    expect(validarPeriodo({ anio: 2026, tipo: 'semestre', mes: null, semestre: 3 })).toMatch(/semestre/);
    expect(validarPeriodo({ anio: 2026, tipo: 'semestre', mes: null, semestre: 2 })).toBeNull();
  });
  it('etiqueta mes y semestre', () => {
    expect(etiquetaPeriodo({ anio: 2026, mes: 3, semestre: null })).toBe('Marzo 2026');
    expect(etiquetaPeriodo({ anio: 2026, mes: null, semestre: 2 })).toBe('2.º semestre 2026');
  });
});

describe('Pantalla de notas por período', () => {
  let f: ComponentFixture<NotasPeriodoComponent>;
  let http: HttpTestingController;
  const texto = () => (f.nativeElement as HTMLElement).textContent ?? '';
  const q = <T extends HTMLElement>(s: string) => (f.nativeElement as HTMLElement).querySelector(s) as T | null;

  async function montar(usuario: UsuarioSesion, respuesta?: object) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(),
      { provide: AuthService, useValue: { usuario: signal(usuario) } }] });
    http = TestBed.inject(HttpTestingController);
    f = TestBed.createComponent(NotasPeriodoComponent);
    f.detectChanges();
    const req = http.expectOne((r) => r.url === URL);
    expect(req.request.method).toBe('GET');
    req.flush(respuesta ?? { periodo: { anio: 2026, mes: 10, semestre: null }, notas: [] });
    await f.whenStable();
    f.detectChanges();
    return req;
  }
  afterEach(() => http?.verify());

  it('consulta al abrir con año y mes (sin semestre ni empresa) y muestra el estado vacío', async () => {
    const req = await montar(sesion('CONTADOR'));
    expect(req.request.params.has('anio')).toBe(true);
    expect(req.request.params.has('mes')).toBe(true);
    expect(req.request.params.has('semestre')).toBe(false);
    expect(req.request.params.has('empresaId')).toBe(false);
    expect(texto()).toContain('Este período todavía no tiene notas');
  });

  it('lista las notas con autor y fecha', async () => {
    await montar(sesion('LECTURA'), { periodo: { anio: 2026, mes: 10, semestre: null }, notas: [nota('1', 'Revisar provisiones')] });
    expect(texto()).toContain('Revisar provisiones');
    expect(texto()).toContain('Ana Auditora');
    expect(texto()).toContain('Octubre 2026');
  });

  it('un rol de solo lectura no ve el formulario y el componente no envía nada', async () => {
    await montar(sesion('LECTURA'));
    expect(q('#np-contenido')).toBeNull();
    expect(texto()).toContain('no registrarlas');
    f.componentInstance.contenido.set('Nota de prueba válida');
    f.componentInstance.guardar();
    http.expectNone((r) => r.method === 'POST');
  });

  it('consultar por semestre envía solo semestre', async () => {
    await montar(sesion('CONTADOR'));
    const c = f.componentInstance;
    c.cambiarTipo('semestre');
    c.semestre.set(2);
    c.consultar();
    const req = http.expectOne((r) => r.url === URL);
    expect(req.request.params.get('semestre')).toBe('2');
    expect(req.request.params.has('mes')).toBe(false);
    req.flush({ periodo: { anio: 2026, mes: null, semestre: 2 }, notas: [] });
    f.detectChanges();
    expect(texto()).toContain('2.º semestre 2026');
  });

  it('validaciones: período inválido y nota demasiado corta no llegan al servidor', async () => {
    await montar(sesion('CONTADOR'));
    const c = f.componentInstance;
    c.anio.set(1990);
    c.consultar();
    expect(c.error()).toMatch(/2000 y 2100/);
    c.anio.set(2026);
    c.contenido.set('abc');
    c.pedirConfirmacion();
    expect(c.error()).toMatch(/al menos 5/);
    expect(c.confirmando()).toBe(false);
    http.expectNone((r) => r.method === 'POST');
  });

  it('crear exige confirmación, envía el cuerpo real y agrega la nota al inicio', async () => {
    await montar(sesion('AUDITOR'), { periodo: { anio: 2026, mes: 10, semestre: null }, notas: [nota('1', 'Nota anterior')] });
    const c = f.componentInstance;
    c.contenido.set('  Nueva observación del auditor  ');
    c.pedirConfirmacion();
    f.detectChanges();
    expect(texto()).toContain('No se podrá editar ni eliminar');
    http.expectNone((r) => r.method === 'POST');            // todavía no se envió
    c.guardar();
    c.guardar();                                            // doble clic: una sola solicitud
    const req = http.expectOne((r) => r.method === 'POST');
    expect(req.request.body).toEqual({ anio: 2026, mes: 10, contenido: 'Nueva observación del auditor' });
    req.flush(nota('2', 'Nueva observación del auditor'));
    f.detectChanges();
    expect(c.lista()!.notas.map((n) => n.id)).toEqual(['2', '1']);
    expect(c.contenido()).toBe('');
    expect(texto()).toContain('Nota registrada');
  });

  it('muestra el mensaje del servidor si falla el guardado y conserva el texto', async () => {
    await montar(sesion('CONTADOR'));
    const c = f.componentInstance;
    c.contenido.set('Nota que será rechazada');
    c.pedirConfirmacion();
    c.guardar();
    http.expectOne((r) => r.method === 'POST').flush({ message: 'Debe enviar exactamente uno de "mes" o "semestre"' }, { status: 400, statusText: 'Bad Request' });
    f.detectChanges();
    expect(texto()).toContain('Debe enviar exactamente uno');
    expect(c.contenido()).toBe('Nota que será rechazada');
    expect(c.guardando()).toBe(false);
  });

  it('error al consultar: mensaje y sin lista', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(),
      { provide: AuthService, useValue: { usuario: signal(sesion('CONTADOR')) } }] });
    http = TestBed.inject(HttpTestingController);
    f = TestBed.createComponent(NotasPeriodoComponent);
    f.detectChanges();
    http.expectOne((r) => r.url === URL).flush({ message: 'anio debe ser un entero' }, { status: 400, statusText: 'Bad Request' });
    f.detectChanges();
    expect(texto()).toContain('anio debe ser un entero');
    expect(f.componentInstance.lista()).toBeNull();
  });
});
