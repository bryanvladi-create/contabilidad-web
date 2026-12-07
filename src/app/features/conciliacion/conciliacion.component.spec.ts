import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { signal } from '@angular/core';
import { API_URL } from '../../core/api.config';
import { AuthService, UsuarioSesion } from '../../core/auth.service';
import { ConciliacionComponent } from './conciliacion.component';
import { ResultadoConciliacion } from './conciliacion.util';

const CUENTA = '11111111-1111-4111-8111-111111111111';
const CSV = 'fecha,descripcion,monto,tipo\n2026-10-13,Pago,10.00,CREDITO';

const cuenta = (id: string, codigo: string, extra: object = {}) => ({
  id, empresaId: 'e', codigo, nombre: 'Cuenta ' + codigo, tipo: 'ACTIVO', naturaleza: 'DEUDORA', nivel: 3,
  cuentaPadreId: null, aceptaMovimiento: true, activo: true, tipoCuentaReporte: null, tieneAsientos: false, ...extra,
});

function sesion(rol: string | null, extra: Partial<UsuarioSesion> = {}): UsuarioSesion {
  return { id: 'u', email: 'x@example.test', nombreCompleto: 'X', esSuperadmin: false, rol, empresaId: 'e',
    permisosExtra: { vigente: false, expiraEn: null }, ...extra };
}

describe('Pantalla de conciliación bancaria', () => {
  let f: ComponentFixture<ConciliacionComponent>;
  let http: HttpTestingController;

  async function montar(usuario: UsuarioSesion) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AuthService, useValue: { usuario: signal(usuario) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    f = TestBed.createComponent(ConciliacionComponent);
    f.detectChanges();
    http.expectOne(`${API_URL}/plan-cuentas`).flush([
      cuenta(CUENTA, '1.1.02.01'),
      cuenta('22222222-2222-4222-8222-222222222222', '2.1.01', { tipo: 'PASIVO', naturaleza: 'ACREEDORA' }),
      cuenta('33333333-3333-4333-8333-333333333333', '1.1', { aceptaMovimiento: false }),
      cuenta('44444444-4444-4444-8444-444444444444', '1.1.09', { activo: false }),
    ]);
    await f.whenStable();
    f.detectChanges();
  }

  const el = () => f.nativeElement as HTMLElement;
  const texto = () => el().textContent ?? '';

  const HISTORIAL = `${API_URL}/conciliacion-bancaria/historial`;
  /** El componente pide el historial al abrirse y después de guardar una conciliación: se responde vacío salvo que el test lo pida. */
  afterEach(() => {
    http?.match((r) => r.method === 'GET' && r.url === HISTORIAL).forEach((r) => r.flush([]));
    http?.verify();
  });

  it('solo ofrece cuentas de activo deudoras, activas y con movimiento', async () => {
    await montar(sesion('CONTADOR'));
    const opciones = [...el().querySelectorAll('#cuenta-conciliacion option')].map((o) => o.textContent!.trim());
    expect(opciones.join('|')).toContain('1.1.02.01');
    expect(opciones.join('|')).not.toContain('2.1.01');
    expect(opciones.join('|')).not.toContain('1.1.09');
    expect(opciones).toHaveLength(2); // placeholder + 1 cuenta
  });

  it('un rol sin permiso ve el aviso y el botón deshabilitado, y no envía nada', async () => {
    await montar(sesion('LECTURA'));
    expect(texto()).toContain('Tu rol no permite conciliar');
    const c = f.componentInstance;
    c.cuentaId.set(CUENTA);
    c.csv.set(CSV);
    c.conciliar();
    http.expectNone(`${API_URL}/conciliacion-bancaria`);
    expect((el().querySelector('#btn-conciliar') as HTMLButtonElement).disabled).toBe(true);
  });

  it('un permiso temporal vigente habilita la pantalla (igual que el servidor)', async () => {
    await montar(sesion('LECTURA', { permisosExtra: { vigente: true, expiraEn: '2099-01-01T00:00:00Z' } }));
    expect(texto()).not.toContain('Tu rol no permite conciliar');
  });

  it('valida en el cliente antes de enviar (sin cuenta, tolerancia o CSV inválidos)', async () => {
    await montar(sesion('CONTADOR'));
    const c = f.componentInstance;
    c.conciliar();
    expect(c.error()).toMatch(/Selecciona la cuenta/);
    c.cuentaId.set(CUENTA);
    c.toleranciaDias.set(400);
    c.conciliar();
    expect(c.error()).toMatch(/entre 0 y 365/);
    c.toleranciaDias.set(5);
    c.csv.set('fecha,descripcion,monto,tipo');
    c.conciliar();
    expect(c.error()).toMatch(/al menos un movimiento/);
    http.expectNone(`${API_URL}/conciliacion-bancaria`);
  });

  it('envía los saldos del extracto y muestra una diferencia de USD 50', async () => {
    await montar(sesion('CONTADOR'));
    const c = f.componentInstance;
    c.cuentaId.set(CUENTA);
    c.csv.set(CSV);
    c.fechaDesde.set('2026-10-01');
    c.fechaHasta.set('2026-10-31');
    c.saldoInicialBanco.set('1000,00');
    c.saldoFinalBanco.set('1010,00');
    c.conciliar();

    const req = http.expectOne(`${API_URL}/conciliacion-bancaria`);
    expect(req.request.body).toMatchObject({
      fechaDesde: '2026-10-01', fechaHasta: '2026-10-31',
      saldoInicialBanco: '1000.00', saldoFinalBanco: '1010.00',
    });
    req.flush({
      cuentaId: CUENTA, totalTransaccionesBanco: 1, totalConciliadas: 1,
      conciliados: [], pendientesEnBanco: [], pendientesEnLibros: [],
      verificacionSaldos: {
        fechaDesde: '2026-10-01', fechaHasta: '2026-10-31',
        extractoConsistente: true, diferenciaInicialCentavos: '5000',
        diferenciaFinalCentavos: '5000', coinciden: false,
      },
    });
    f.detectChanges();
    expect(texto()).toContain('Conciliación pendiente de revisión');
    expect(texto()).toContain('Al cierre: 50,00 USD');
  });

  it('envía cuentaId, csv y toleranciaDias (sin empresaId) y muestra el resultado real', async () => {
    await montar(sesion('CONTADOR'));
    http.expectOne({ method: 'GET', url: HISTORIAL }).flush([]);
    const c = f.componentInstance;
    c.cuentaId.set(CUENTA);
    c.csv.set(CSV);
    c.toleranciaDias.set(3);
    c.conciliar();
    expect(c.cargando()).toBe(true);
    c.conciliar(); // doble clic: no duplica la solicitud
    const req = http.expectOne(`${API_URL}/conciliacion-bancaria`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ cuentaId: CUENTA, csv: CSV, toleranciaDias: 3, guardar: false });
    const respuesta: ResultadoConciliacion = {
      cuentaId: CUENTA, totalTransaccionesBanco: 3, totalConciliadas: 1,
      conciliados: [{
        banco: { fecha: '2026-10-13T00:00:00.000Z', descripcion: 'Pago cliente', monto: 10, tipo: 'CREDITO' },
        libro: { asientoDetalleId: 'd1', asientoId: 'a1', numeroAsiento: 7, fecha: '2026-10-12T00:00:00.000Z', glosa: 'Cobro', monto: 10, tipo: 'CREDITO' },
      }],
      pendientesEnBanco: [
        { fecha: '2026-10-14T00:00:00.000Z', descripcion: 'Comisión', monto: 1.5, tipo: 'DEBITO' },
        { fecha: '2026-10-15T00:00:00.000Z', descripcion: 'Interés', monto: 0.5, tipo: 'CREDITO' },
      ],
      pendientesEnLibros: [
        { asientoDetalleId: 'd2', asientoId: 'a2', numeroAsiento: 9, fecha: '2026-10-14T00:00:00.000Z', glosa: 'Cheque 100', monto: 40, tipo: 'DEBITO' },
        { asientoDetalleId: 'd3', asientoId: 'a3', numeroAsiento: 1, fecha: '2025-01-02T00:00:00.000Z', glosa: 'Histórico', monto: 5, tipo: 'DEBITO' },
      ],
    };
    req.flush(respuesta);
    http.expectNone({ method: 'GET', url: `${API_URL}/conciliacion-bancaria/historial` });
    c.toleranciaDias.set(4);
    c.guardarRevision();
    http.expectNone({ method: 'POST', url: `${API_URL}/conciliacion-bancaria` });
    c.toleranciaDias.set(3);
    c.guardarRevision();
    const guardar = http.expectOne({ method: 'POST', url: `${API_URL}/conciliacion-bancaria` });
    expect(guardar.request.body).toEqual({ cuentaId: CUENTA, csv: CSV, toleranciaDias: 3, guardar: true });
    guardar.flush({ ...respuesta, conciliacionId: 'guardada' });
    http.expectOne({ method: 'GET', url: `${API_URL}/conciliacion-bancaria/historial` }).flush([]);
    f.detectChanges();

    expect(c.cargando()).toBe(false);
    expect(texto()).toContain('Pago cliente');
    expect(texto()).toContain('#7');
    expect(texto()).toContain('13/10/2026');
    // Pendientes en banco
    c.elegirPestana('pendientesBanco');
    f.detectChanges();
    expect(texto()).toContain('Comisión');
    expect(texto()).toContain('Entradas 0.50');
    expect(texto()).toContain('Salidas 1.50');
    // Pendientes en libros: el histórico queda oculto por la vista de rango, pero el resumen lo declara
    c.elegirPestana('pendientesLibros');
    f.detectChanges();
    expect(texto()).toContain('Cheque 100');
    expect(texto()).not.toContain('Histórico');
    expect(c.ocultosPorRango()).toBe(1);
    c.alCambiarRango(false);
    f.detectChanges();
    expect(texto()).toContain('Histórico');
  });

  it('muestra estados vacíos cuando nada concilia', async () => {
    await montar(sesion('CONTADOR'));
    const c = f.componentInstance;
    c.cuentaId.set(CUENTA);
    c.csv.set(CSV);
    c.conciliar();
    http.expectOne(`${API_URL}/conciliacion-bancaria`).flush({
      cuentaId: CUENTA, totalTransaccionesBanco: 1, totalConciliadas: 0, conciliados: [],
      pendientesEnBanco: [{ fecha: '2026-10-13T00:00:00.000Z', descripcion: 'X', monto: 1, tipo: 'DEBITO' }], pendientesEnLibros: [],
    });
    f.detectChanges();
    expect(texto()).toContain('Ningún movimiento del extracto pudo emparejarse');
  });

  it('muestra el mensaje del servidor en 400 y 403, y permite reintentar', async () => {
    await montar(sesion('CONTADOR'));
    const c = f.componentInstance;
    c.cuentaId.set(CUENTA);
    c.csv.set(CSV);
    c.conciliar();
    http.expectOne(`${API_URL}/conciliacion-bancaria`).flush(
      { message: 'Fila 2: tipo DEBITO o CREDITO requerido' }, { status: 400, statusText: 'Bad Request' });
    f.detectChanges();
    expect(texto()).toContain('Fila 2: tipo DEBITO o CREDITO requerido');
    expect(c.cargando()).toBe(false);
    expect(c.resultado()).toBeNull();

    c.conciliar();
    http.expectOne(`${API_URL}/conciliacion-bancaria`).flush(
      { message: 'Tu rol no tiene permiso para realizar esta operación' }, { status: 403, statusText: 'Forbidden' });
    f.detectChanges();
    expect(texto()).toContain('Tu rol no tiene permiso');
  });

  it('informa si el plan de cuentas no carga', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AuthService, useValue: { usuario: signal(sesion('CONTADOR')) } }],
    });
    http = TestBed.inject(HttpTestingController);
    f = TestBed.createComponent(ConciliacionComponent);
    f.detectChanges();
    http.expectOne(`${API_URL}/plan-cuentas`).flush({ message: 'boom' }, { status: 500, statusText: 'Error' });
    await f.whenStable();
    f.detectChanges();
    expect(texto()).toContain('boom');
  });

  it('envía el mapeo solo cuando se llenan las opciones de importación', async () => {
    await montar(sesion('CONTADOR'));
    const c = f.componentInstance;
    c.cuentaId.set(CUENTA);
    c.csv.set('Fecha;Detalle;Importe\n13/10/2026;Pago;10,00');
    c.formatoFecha.set('DMY');
    c.montoConSigno.set(true);
    c.cambiarColumna('descripcion', '2');
    c.conciliar();
    const req = http.expectOne(`${API_URL}/conciliacion-bancaria`);
    expect(req.request.body.mapeo).toEqual({ descripcion: 2, montoConSigno: true, formatoFecha: 'DMY' });
    req.flush({ message: 'Fila 2: ...' }, { status: 400, statusText: 'Bad Request' });
  });

  describe('historial', () => {
    const item = (id: string) => ({
      id, cuentaId: CUENTA, cuenta: { codigo: '1.1.02.01', nombre: 'Banco' }, creadoEn: '2026-10-20T15:30:00.000Z',
      creadoPor: { id: 'u', nombreCompleto: 'Carla Contadora' }, toleranciaDias: 3, fechaDesde: '2026-03-10', fechaHasta: '2026-03-20',
      totalMovimientos: 3, totalConciliados: 2, totalPendientesBanco: 1, totalPendientesLibros: 1, estado: 'CON_PENDIENTES',
    });
    const guardada = (extra: object = {}) => ({
      ...item('h1'),
      resultado: { cuentaId: CUENTA, totalTransaccionesBanco: 3, totalConciliadas: 2,
        conciliados: [{ banco: { fecha: '2026-03-10T00:00:00.000Z', descripcion: 'Deposito antiguo', monto: 100, tipo: 'CREDITO' },
          libro: { asientoDetalleId: 'd', asientoId: 'a', numeroAsiento: 4, fecha: '2026-03-09T00:00:00.000Z', glosa: 'Cobro', monto: 100, tipo: 'CREDITO' } }],
        pendientesEnBanco: [{ fecha: '2026-03-20T00:00:00.000Z', descripcion: 'Transferencia pendiente', monto: 40, tipo: 'CREDITO' }], pendientesEnLibros: [] },
      ...extra,
    });
    async function montarConHistorial(filas: object[]) {
      TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AuthService, useValue: { usuario: signal(sesion('CONTADOR')) } }] });
      http = TestBed.inject(HttpTestingController);
      f = TestBed.createComponent(ConciliacionComponent);
      f.detectChanges();
      http.expectOne(`${API_URL}/plan-cuentas`).flush([cuenta(CUENTA, '1.1.02.01')]);
      http.expectOne(HISTORIAL).flush(filas);
      await f.whenStable();
      f.detectChanges();
    }

    it('lista las conciliaciones guardadas con cuenta, usuario y estado; vacío muestra la leyenda', async () => {
      await montarConHistorial([item('h1')]);
      expect(texto()).toContain('Carla Contadora');
      expect(texto()).toContain('Con pendientes');
      expect(texto()).toContain('1.1.02.01 — Banco');
    });
    it('sin conciliaciones guardadas muestra el estado vacío', async () => {
      await montarConHistorial([]);
      expect(texto()).toContain('Todavía no hay conciliaciones guardadas');
    });
    it('abrir muestra exactamente el resultado guardado con el aviso de que no se recalcula', async () => {
      await montarConHistorial([item('h1')]);
      f.componentInstance.abrir(item('h1') as any);
      http.expectOne(`${HISTORIAL}/h1`).flush(guardada());
      f.detectChanges();
      expect(texto()).toContain('Deposito antiguo');
      expect(texto()).toContain('no se recalcula');
      expect(f.componentInstance.toleranciaUsada()).toBe(3);
      expect(f.componentInstance.guardadaId()).toBe('h1');
    });
    it('eliminar pide confirmación, llama DELETE, la quita de la lista y cierra el resultado abierto', async () => {
      await montarConHistorial([item('h1')]);
      f.componentInstance.abrir(item('h1') as any);
      http.expectOne(`${HISTORIAL}/h1`).flush(guardada());
      f.componentInstance.confirmandoEliminarId.set('h1');
      f.detectChanges();
      expect(texto()).toContain('¿Eliminar del historial?');
      http.expectNone((r) => r.method === 'DELETE');
      f.componentInstance.eliminar(item('h1') as any);
      f.componentInstance.eliminar(item('h1') as any); // doble clic: una sola solicitud
      http.expectOne((r) => r.method === 'DELETE' && r.url === `${HISTORIAL}/h1`).flush({ id: 'h1', eliminadoEn: '2026-10-21T00:00:00.000Z' });
      f.detectChanges();
      expect(f.componentInstance.historial()).toEqual([]);
      expect(f.componentInstance.resultado()).toBeNull();
      expect(texto()).toContain('Los asientos no se modificaron');
    });
    it('si el servidor responde 404 al abrir, informa y refresca el historial', async () => {
      await montarConHistorial([item('h1')]);
      f.componentInstance.abrir(item('h1') as any);
      http.expectOne(`${HISTORIAL}/h1`).flush({ message: 'Conciliación no encontrada' }, { status: 404, statusText: 'Not Found' });
      http.expectOne(HISTORIAL).flush([]);
      f.detectChanges();
      expect(texto()).toContain('Conciliación no encontrada');
      expect(f.componentInstance.historial()).toEqual([]);
    });
    it('«Crear asiento» navega al libro diario con el movimiento precargado, sin crear nada', async () => {
      await montarConHistorial([]);
      const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      f.componentInstance.resultado.set(guardada().resultado as any);
      f.componentInstance.guardadaId.set('h1');
      f.componentInstance.elegirPestana('pendientesBanco');
      f.detectChanges();
      (el().querySelector('[data-testid="crear-asiento"]') as HTMLButtonElement).click();
      expect(navegar).toHaveBeenCalledWith(['/libro-diario'], { state: { prefillAsientoBanco: {
        cuentaId: CUENTA, fecha: '2026-03-20', descripcion: 'Transferencia pendiente', monto: 40, tipo: 'CREDITO', conciliacionId: 'h1' } } });
      http.expectNone((r) => r.method === 'POST');
    });
  });

  // ---- Bloque 4 (M8, observación 7): LECTURA con permiso temporal en la pantalla de conciliación ----
  describe('LECTURA con permiso temporal', () => {
    const POST_CONCILIAR = `${API_URL}/conciliacion-bancaria`;
    const botonDeshabilitado = () => (el().querySelector('#btn-conciliar') as HTMLButtonElement).disabled;
    const preparar = () => { const c = f.componentInstance; c.cuentaId.set(CUENTA); c.csv.set(CSV); f.detectChanges(); return c; };
    const respuestaMinima: ResultadoConciliacion = { cuentaId: CUENTA, totalTransaccionesBanco: 1, totalConciliadas: 0, conciliados: [], pendientesEnBanco: [], pendientesEnLibros: [] };

    it('permiso VENCIDO: aviso, botón deshabilitado y no se envía nada', async () => {
      await montar(sesion('LECTURA', { permisosExtra: { vigente: true, expiraEn: '2020-01-01T00:00:00Z' } }));
      const c = preparar();
      expect(c.puedeConciliar()).toBe(false);
      expect(texto()).toContain('Tu rol no permite conciliar');
      expect(botonDeshabilitado()).toBe(true);
      c.conciliar();
      http.expectNone(POST_CONCILIAR);
    });

    it.each([
      ['expiraEn nulo', null],
      ['expiraEn vacío', ''],
      ['expiraEn que no es una fecha', 'vigente'],
    ])('«vigente» sin fecha de vencimiento válida no cuenta como permiso (%s)', async (_n, expiraEn) => {
      await montar(sesion('LECTURA', { permisosExtra: { vigente: true, expiraEn } as any }));
      const c = preparar();
      expect(c.puedeConciliar()).toBe(false);
      expect(texto()).toContain('Tu rol no permite conciliar');
      expect(botonDeshabilitado()).toBe(true);
      c.conciliar();
      http.expectNone(POST_CONCILIAR);
    });

    it('con permiso VIGENTE la conciliación sí se envía; si el servidor responde 403 muestra su mensaje y permite reintentar', async () => {
      await montar(sesion('LECTURA', { permisosExtra: { vigente: true, expiraEn: '2099-01-01T00:00:00Z' } }));
      const c = preparar();
      expect(c.puedeConciliar()).toBe(true);
      expect(botonDeshabilitado()).toBe(false);
      c.conciliar();
      const req = http.expectOne(POST_CONCILIAR);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toMatchObject({ cuentaId: CUENTA, guardar: false });
      req.flush({ message: 'Tu rol no tiene permiso para realizar esta operación' }, { status: 403, statusText: 'Forbidden' });
      f.detectChanges();
      expect(c.cargando()).toBe(false);
      expect(c.error()).toBe('Tu rol no tiene permiso para realizar esta operación');
      expect(texto()).toContain('Tu rol no tiene permiso para realizar esta operación');
      // El permiso se renovó en el servidor: el reintento se envía desde la misma pantalla.
      c.conciliar();
      http.expectOne(POST_CONCILIAR).flush(respuestaMinima);
      f.detectChanges();
      expect(c.error()).toBeNull();
    });

    it('el permiso que VENCE con la pantalla abierta bloquea los controles cuando el reloj se refresca (15 s), sin recargar', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
      try {
        vi.setSystemTime(new Date('2026-11-01T12:00:00Z'));
        await montar(sesion('LECTURA', { permisosExtra: { vigente: true, expiraEn: '2026-11-01T12:00:20Z' } }));
        const c = preparar();
        expect(c.puedeConciliar()).toBe(true);
        expect(texto()).not.toContain('Tu rol no permite conciliar');
        expect(botonDeshabilitado()).toBe(false);

        vi.advanceTimersByTime(15_000); // 12:00:15 — todavía vigente
        f.detectChanges();
        expect(c.puedeConciliar()).toBe(true);
        expect(botonDeshabilitado()).toBe(false);

        vi.advanceTimersByTime(15_000); // 12:00:30 — venció; el reloj lo refleja sin recargar
        f.detectChanges();
        expect(c.puedeConciliar()).toBe(false);
        expect(texto()).toContain('Tu rol no permite conciliar');
        expect(botonDeshabilitado()).toBe(true);
        c.conciliar();
        http.expectNone(POST_CONCILIAR);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
