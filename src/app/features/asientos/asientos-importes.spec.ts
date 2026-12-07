import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { API_URL } from '../../core/api.config';
import { AsientosComponent } from './asientos.component';
import { PlanCuenta } from '../plan-cuentas/plan-cuentas.service';
import { Asiento } from './asientos.service';

describe('Envío de importes y operación en Libro diario', () => {
  let f: ComponentFixture<AsientosComponent>;
  let http: HttpTestingController;
  const cuentaCliente = '11111111-1111-4111-8111-111111111111';
  const cuentaIngreso = '22222222-2222-4222-8222-222222222222';
  const cuentaIva = '33333333-3333-4333-8333-333333333333';
  const cliente = '44444444-4444-4444-8444-444444444444';
  const fila = (estado: 'BORRADOR' | 'CONFIRMADO' = 'BORRADOR'): Asiento => ({
    id: '55555555-5555-4555-8555-555555555555', empresaId: 'empresa', numero: 91,
    fecha: '2026-10-14', glosa: 'Factura física ficticia 916 ya contabilizada',
    origen: 'MANUAL', estado, tipoOperacion: 'VENTA', totalDebe: '115.00', totalHaber: '115.00',
    creadoPor: 'usuario', creadoEn: '2026-10-14T12:00:00Z',
    revisado: false, revisadoEn: null, revisadoPor: null, totalNotas: 0,
    asientoDetalles: [
      { cuentaId: cuentaCliente, debe: '115.00', haber: '0.00', clienteId: cliente },
      { cuentaId: cuentaIngreso, debe: '0.00', haber: '100.00' },
      { cuentaId: cuentaIva, debe: '0.00', haber: '15.00' },
    ],
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AsientosComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), {
        provide: AuthService,
        useValue: { usuario: signal({ esSuperadmin: true, rol: 'ADMIN' }), empresaCambiando$: new Subject<void>() },
      }],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    f = TestBed.createComponent(AsientosComponent);
    for (const ruta of ['asientos', 'plan-cuentas', 'clientes', 'proveedores']) http.expectOne(`${API_URL}/${ruta}`).flush([]);
    f.detectChanges();
    await f.whenStable();
  });

  afterEach(() => http.verify());

  function preparar() {
    const c = f.componentInstance;
    c.form.patchValue({ fecha: '2026-10-14', glosa: fila().glosa });
    c.agregarLinea();
    c.lineas.at(0).patchValue({ cuentaId: cuentaCliente, debe: 115, haber: 0, clienteId: cliente });
    c.lineas.at(1).patchValue({ cuentaId: cuentaIngreso, debe: 0, haber: 100 });
    c.lineas.at(2).patchValue({ cuentaId: cuentaIva, debe: 0, haber: 15 });
    const select = f.nativeElement.querySelector('#crear-operacion-asiento') as HTMLSelectElement;
    select.value = 'VENTA'; select.dispatchEvent(new Event('change', { bubbles: true }));
    c.recalcular(); f.detectChanges();
  }

  function comprobarDetalles(detalles: { debe: number; haber: number; clienteId?: string }[]) {
    expect(detalles).toHaveLength(3);
    expect(detalles.map(d => [d.debe, d.haber])).toEqual([[115, 0], [0, 100], [0, 15]]);
    expect(detalles[0].clienteId).toBe(cliente);
    for (const d of detalles) {
      expect(typeof d.debe).toBe('number'); expect(typeof d.haber).toBe('number');
    }
  }

  it('prioriza comisiones y bancos según el lado y permite cambiar la cuenta sugerida', async () => {
    const c = f.componentInstance;
    const cuenta = (id: string, codigo: string, nombre: string, tipo: PlanCuenta['tipo']): PlanCuenta => ({
      id, codigo, nombre, tipo, empresaId: 'empresa', naturaleza: 'DEUDORA', nivel: 4,
      cuentaPadreId: null, aceptaMovimiento: true, activo: true, tipoCuentaReporte: null, tieneAsientos: false,
    });
    c.cuentas.set([
      cuenta('banco', '1.01.01.02', 'Bancos', 'ACTIVO'),
      { ...cuenta(cuentaCliente, '1.01.02', 'Clientes', 'ACTIVO'), tipoCuentaReporte: 'CXC' },
      cuenta('comision', '5.02.03.02', 'Comisiones bancarias', 'GASTO'),
      { ...cuenta('deshabilitada', '5.02.03.03', 'Comisión bancaria anterior', 'GASTO'), activo: false },
    ]);
    c.lineas.at(0).patchValue({ debe: 2.5, cuentaId: 'banco' });
    c.lineas.at(1).patchValue({ haber: 2.5 });
    f.detectChanges();
    await f.whenStable();

    const el = f.nativeElement as HTMLElement;
    const guia = el.querySelector<HTMLSelectElement>('#guia-asiento')!;
    const pickers = el.querySelectorAll<HTMLElement>('form app-cuenta-picker');
    const boton = (indice: number) => pickers[indice].querySelector<HTMLButtonElement>('button')!;
    const abrir = (indice: number) => {
      boton(indice).click();
      f.detectChanges();
    };
    const primeraCuenta = (indice: number) => pickers[indice].querySelector('button[data-cuenta]')?.getAttribute('data-cuenta');

    guia.value = 'COMISION';
    guia.dispatchEvent(new Event('change', { bubbles: true }));
    f.detectChanges();
    await f.whenStable();

    abrir(0);
    expect(primeraCuenta(0)).toBe('comision');
    expect(boton(0).textContent).toContain('Bancos');
    expect(pickers[0].querySelector('[data-cuenta="deshabilitada"]')).toBeNull();
    abrir(0);
    abrir(1);
    expect(primeraCuenta(1)).toBe('banco');
    abrir(1);
    expect(el.textContent).toContain('Debe en Bancos registra una entrada de dinero.');
    expect(c.form.controls.tipoOperacion.value).toBe('');

    c.lineas.at(0).patchValue({ debe: 0, haber: 2.5 });
    f.detectChanges();
    await f.whenStable();
    abrir(0);
    expect(primeraCuenta(0)).toBe('banco');
    expect(boton(0).textContent).toContain('Bancos');
    abrir(0);
    expect(el.textContent).toContain('Haber en Bancos registra una salida de dinero.');

    guia.value = 'COBRO';
    guia.dispatchEvent(new Event('change', { bubbles: true }));
    f.detectChanges();
    await f.whenStable();
    abrir(0);
    expect(primeraCuenta(0)).toBe(cuentaCliente);
    const busqueda = pickers[0].querySelector<HTMLInputElement>('input')!;
    busqueda.value = 'comision';
    busqueda.dispatchEvent(new Event('input', { bubbles: true }));
    f.detectChanges();
    busqueda.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(c.lineas.at(0).controls.cuentaId.value).toBe('comision');
    http.expectNone({ method: 'POST', url: `${API_URL}/asientos` });
  });

  it('indica en qué lado falta el importe y qué línea necesita cuenta', () => {
    const c = f.componentInstance;
    c.form.controls.glosa.setValue('Pago de prueba');
    c.lineas.at(0).patchValue({ cuentaId: cuentaCliente, debe: 2.5 });
    c.lineas.at(1).patchValue({ haber: 1 });
    f.detectChanges();
    const resumen = f.nativeElement.querySelector('#resumen-asiento').textContent;
    expect(resumen).toContain('Línea 2 · Selecciona la cuenta');
    expect(resumen).toMatch(/Faltan USD 1[.,]50 en el Haber/);
    expect(c.puedeGuardar()).toBe(false);
  });

  it('crear y confirmar envía los ceros numéricos, la operación VENTA y el cliente', () => {
    preparar();
    (f.nativeElement.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    const req = http.expectOne({ method: 'POST', url: `${API_URL}/asientos` });
    expect(req.request.body).toMatchObject({ estado: 'CONFIRMADO', tipoOperacion: 'VENTA' });
    comprobarDetalles(req.request.body.detalles);
    req.flush(fila('CONFIRMADO')); http.expectOne(`${API_URL}/asientos`).flush([fila('CONFIRMADO')]);
    expect(f.componentInstance.form.controls.tipoOperacion.value).toBe('');
  });

  it('guardar borrador conserva ambos lados de cada línea, también al crear', () => {
    preparar(); f.componentInstance.guardarComoBorrador();
    const req = http.expectOne({ method: 'POST', url: `${API_URL}/asientos` });
    expect(req.request.body.estado).toBe('BORRADOR'); comprobarDetalles(req.request.body.detalles);
    req.flush(fila()); http.expectOne(`${API_URL}/asientos`).flush([fila()]);
  });

  it('editar conserva VENTA y convierte los importes de la respuesta decimal a números con ceros', async () => {
    f.componentInstance.abrirModalEditar(fila()); f.detectChanges();
    await f.whenStable();
    expect((f.nativeElement.querySelector('#editar-operacion-asiento') as HTMLSelectElement).value).toBe('VENTA');
    f.componentInstance.guardarEditar();
    const req = http.expectOne({ method: 'PATCH', url: `${API_URL}/asientos/${fila().id}/editar` });
    expect(req.request.body.tipoOperacion).toBe('VENTA'); comprobarDetalles(req.request.body.detalles);
    req.flush(fila()); http.expectOne(`${API_URL}/asientos`).flush([fila()]);
  });

  it('el selector de edición permite clasificar un borrador que antes no tenía operación', async () => {
    f.componentInstance.abrirModalEditar({ ...fila(), tipoOperacion: null }); f.detectChanges();
    await f.whenStable();
    const select = f.nativeElement.querySelector('#editar-operacion-asiento') as HTMLSelectElement;
    select.value = 'COMPRA'; select.dispatchEvent(new Event('change', { bubbles: true }));
    f.componentInstance.guardarEditar();
    const req = http.expectOne({ method: 'PATCH', url: `${API_URL}/asientos/${fila().id}/editar` });
    expect(req.request.body.tipoOperacion).toBe('COMPRA');
    req.flush({ ...fila(), tipoOperacion: 'COMPRA' }); http.expectOne(`${API_URL}/asientos`).flush([]);
  });

  it('reemplazar también conserva ceros y no añade campos de operación que ese DTO no admite', () => {
    f.componentInstance.abrirModalReemplazar(fila('CONFIRMADO'));
    f.componentInstance.motivoAnulacion.set('Corrección ficticia de la prueba');
    f.componentInstance.confirmarAccion();
    const req = http.expectOne({ method: 'POST', url: `${API_URL}/asientos/${fila().id}/reemplazar` });
    comprobarDetalles(req.request.body.nuevoAsiento.detalles);
    expect(req.request.body.nuevoAsiento).not.toHaveProperty('tipoOperacion');
    req.flush({ mensaje: 'Reemplazado', asientoAnuladoId: fila().id, reversionId: 'reversion', nuevoAsientoId: 'nuevo' });
    http.expectOne(`${API_URL}/asientos`).flush([]);
  });

  it('un error del API conserva fecha, operación, importes y tercero para corregir sin duplicar', () => {
    preparar(); f.componentInstance.guardarComoBorrador();
    const req = http.expectOne({ method: 'POST', url: `${API_URL}/asientos` });
    req.flush({ message: 'El período está cerrado' }, { status: 409, statusText: 'Conflict' });
    expect(f.componentInstance.errorForm()).toBe('El período está cerrado');
    expect(f.componentInstance.form.getRawValue()).toMatchObject({ fecha: '2026-10-14', tipoOperacion: 'VENTA' });
    expect(f.componentInstance.lineas.at(0).getRawValue()).toMatchObject({ debe: 115, haber: 0, clienteId: cliente });
    expect(f.componentInstance.guardandoBorrador()).toBe(false);
  });
});
