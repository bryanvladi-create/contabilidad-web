import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { API_URL } from '../../core/api.config';
import { AuthService } from '../../core/auth.service';
import { AsientosComponent } from './asientos.component';
import { validarPrefillBanco } from './asientos.service';

const CUENTA = '11111111-1111-4111-8111-111111111111';
const base = { cuentaId: CUENTA, fecha: '2026-03-20', descripcion: ' Transferencia ', monto: 40, tipo: 'CREDITO' };

describe('validarPrefillBanco', () => {
  it('acepta datos completos y limpia la descripción', () => {
    expect(validarPrefillBanco(base)).toMatchObject({ cuentaId: CUENTA, descripcion: 'Transferencia', monto: 40, tipo: 'CREDITO' });
  });
  it.each([
    ['sin cuenta', { ...base, cuentaId: '' }], ['fecha mala', { ...base, fecha: '20/03/2026' }], ['monto cero', { ...base, monto: 0 }],
    ['monto negativo', { ...base, monto: -5 }], ['monto con 3 decimales', { ...base, monto: 1.005 }], ['monto texto', { ...base, monto: '40' }],
    ['tipo ajeno', { ...base, tipo: 'DEBE' }], ['sin descripción', { ...base, descripcion: '  ' }], ['nulo', null], ['texto', 'x'],
  ])('rechaza %s', (_n, v) => expect(validarPrefillBanco(v)).toBeNull());
});

describe('Libro diario: asiento iniciado desde la conciliación', () => {
  let http: HttpTestingController;
  async function montar(estado: unknown) {
    history.replaceState({ prefillAsientoBanco: estado }, '');
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(),
      { provide: AuthService, useValue: { usuario: signal({ id: 'u', esSuperadmin: false, rol: 'CONTADOR', empresaId: 'e', permisosExtra: { vigente: false } }), empresaCambiando$: new Subject() } }] });
    http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(AsientosComponent);
    f.detectChanges();
    http.match(() => true).forEach((r) => r.flush([]));
    await f.whenStable();
    f.detectChanges();
    return f;
  }
  afterEach(() => { history.replaceState({}, ''); });

  it('entrada de dinero (CREDITO): Debe en el banco, Haber en la contrapartida vacía, origen CONCILIACION_BANCARIA y nada se crea solo', async () => {
    const f = await montar(base);
    const c = f.componentInstance;
    const l = c.form.getRawValue();
    expect(l.fecha).toBe('2026-03-20');
    expect(l.glosa).toBe('Conciliación bancaria: Transferencia');
    expect(l.lineas).toHaveLength(2);
    expect(l.lineas[0]).toMatchObject({ cuentaId: CUENTA, debe: 40, haber: 0 });
    expect(l.lineas[1]).toMatchObject({ cuentaId: '', debe: 0, haber: 40 });
    expect(c.prefillBanco()).not.toBeNull();
    expect((f.nativeElement as HTMLElement).querySelector('[data-testid="aviso-prefill-banco"]')).not.toBeNull();
    // Falta la contrapartida: no se puede guardar y no se envía ningún POST.
    c.guardar();
    expect(c.errorForm()).toMatch(/obligatorios/);
    http.expectNone((r) => r.method === 'POST');
    // Descartar deja el formulario como un asiento nuevo.
    c.descartarPrefillBanco();
    expect(c.prefillBanco()).toBeNull();
    expect(c.form.getRawValue().glosa).toBe('');
    expect(c.form.getRawValue().lineas[0]).toMatchObject({ cuentaId: '', debe: 0, haber: 0 });
  });

  it('salida de dinero (DEBITO): Haber en el banco y Debe en la contrapartida', async () => {
    const f = await montar({ ...base, tipo: 'DEBITO', monto: 5.5 });
    const l = f.componentInstance.form.getRawValue().lineas;
    expect(l[0]).toMatchObject({ cuentaId: CUENTA, debe: 0, haber: 5.5 });
    expect(l[1]).toMatchObject({ debe: 5.5, haber: 0 });
  });

  it('con datos inválidos no precarga nada', async () => {
    const f = await montar({ ...base, monto: 0 });
    expect(f.componentInstance.prefillBanco()).toBeNull();
    expect(f.componentInstance.form.getRawValue().glosa).toBe('');
  });

  it('el estado de navegación se consume: recargar no repite el prefill', async () => {
    await montar(base);
    expect(history.state?.prefillAsientoBanco).toBeUndefined();
  });

  it('al elegir la contrapartida y confirmar, el asiento se envía con origen CONCILIACION_BANCARIA y partida doble', async () => {
    const f = await montar(base);
    const c = f.componentInstance;
    c.lineas.at(1).patchValue({ cuentaId: '22222222-2222-4222-8222-222222222222' });
    c.recalcular();
    c.guardar();
    const req = http.expectOne((r) => r.method === 'POST' && r.url === `${API_URL}/asientos`);
    expect(req.request.body.origen).toBe('CONCILIACION_BANCARIA');
    expect(req.request.body.estado).toBe('CONFIRMADO');
    expect(req.request.body.detalles).toEqual([
      { cuentaId: CUENTA, debe: 40, haber: 0 },
      { cuentaId: '22222222-2222-4222-8222-222222222222', debe: 0, haber: 40 },
    ]);
    req.flush({ id: 'a', numero: 9 });
    http.match(() => true).forEach((r) => r.flush([]));
  });

  // ---- Bloque 4 (M8, observación 5): «Guardar borrador» desde un asiento iniciado en la conciliación ----
  const CONTRA = '22222222-2222-4222-8222-222222222222';
  const POST_ASIENTOS = (r: { method: string; url: string }) => r.method === 'POST' && r.url === `${API_URL}/asientos`;

  it('«Guardar borrador» con la contrapartida elegida envía BORRADOR y origen CONCILIACION_BANCARIA, confirma y consume el prefill', async () => {
    const f = await montar(base);
    const c = f.componentInstance;
    c.lineas.at(1).patchValue({ cuentaId: CONTRA });
    c.recalcular();
    c.guardarComoBorrador();
    const req = http.expectOne(POST_ASIENTOS);
    expect(req.request.body).toMatchObject({ estado: 'BORRADOR', origen: 'CONCILIACION_BANCARIA', fecha: '2026-03-20', glosa: 'Conciliación bancaria: Transferencia' });
    expect(req.request.body.detalles).toEqual([
      { cuentaId: CUENTA, debe: 40, haber: 0 },
      { cuentaId: CONTRA, debe: 0, haber: 40 },
    ]);
    req.flush({ id: 'a', numero: 15 });
    http.match(() => true).forEach((r) => r.flush([]));
    f.detectChanges();
    expect(c.exito()).toBe('Asiento #15 guardado como BORRADOR. Revísalo y confírmalo cuando esté listo.');
    expect(c.prefillBanco()).toBeNull();
    expect(c.guardandoBorrador()).toBe(false);
  });

  it('«Guardar borrador» sin contrapartida no envía nada y conserva el prefill para completarlo', async () => {
    const f = await montar(base);
    const c = f.componentInstance;
    c.guardarComoBorrador();
    expect(c.errorForm()).toMatch(/obligatorios/);
    http.expectNone(POST_ASIENTOS);
    expect(c.prefillBanco()).not.toBeNull();
    const v = c.form.getRawValue();
    expect(v.glosa).toBe('Conciliación bancaria: Transferencia');
    expect(v.lineas[0]).toMatchObject({ cuentaId: CUENTA, debe: 40, haber: 0 });
    expect(v.lineas[1]).toMatchObject({ cuentaId: '', debe: 0, haber: 40 });
  });

  it('si el servidor rechaza el borrador (400) muestra su mensaje, conserva el prefill y lo escrito, y permite corregir y reintentar', async () => {
    const f = await montar(base);
    const c = f.componentInstance;
    c.lineas.at(1).patchValue({ cuentaId: CONTRA });
    c.recalcular();
    c.guardarComoBorrador();
    http.expectOne(POST_ASIENTOS).flush({ message: 'La fecha cae en un período cerrado' }, { status: 400, statusText: 'Bad Request' });
    f.detectChanges();
    expect(c.errorForm()).toBe('La fecha cae en un período cerrado');
    expect(c.exito()).toBeNull();
    expect(c.prefillBanco()).not.toBeNull();
    expect(c.guardandoBorrador()).toBe(false);
    const v = c.form.getRawValue();
    expect(v.glosa).toBe('Conciliación bancaria: Transferencia');
    expect(v.lineas[1]).toMatchObject({ cuentaId: CONTRA, haber: 40 });
    // El usuario corrige y reintenta con la misma pantalla.
    c.form.patchValue({ fecha: '2026-03-21' });
    c.guardarComoBorrador();
    const reintento = http.expectOne(POST_ASIENTOS);
    expect(reintento.request.body).toMatchObject({ estado: 'BORRADOR', origen: 'CONCILIACION_BANCARIA', fecha: '2026-03-21' });
    reintento.flush({ id: 'b', numero: 16 });
    http.match(() => true).forEach((r) => r.flush([]));
    expect(c.prefillBanco()).toBeNull();
  });
});
