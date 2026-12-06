import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Subject } from 'rxjs';
import { API_URL } from '../../core/api.config';
import { AuthService, UsuarioSesion } from '../../core/auth.service';
import { RelojService } from '../../core/reloj.service';
import { PeriodoItem, PeriodosService } from './periodos.service';
import { PeriodosComponent } from './periodos.component';

const periodosPrueba: PeriodoItem[] = [
  {
    id: 'anual-2026', anio: 2026, mes: null,
    fechaInicio: '2026-01-01T00:00:00.000Z', fechaFin: '2026-12-31T00:00:00.000Z',
    estado: 'ABIERTO', cerradoEn: null, cerradoPor: null, asientoCierreId: null,
  },
  {
    id: 'mes-2026-01', anio: 2026, mes: 1,
    fechaInicio: '2026-01-01T00:00:00.000Z', fechaFin: '2026-01-31T00:00:00.000Z',
    estado: 'ABIERTO', cerradoEn: null, cerradoPor: null, asientoCierreId: null,
  },
  {
    id: 'anual-2025', anio: 2025, mes: null,
    fechaInicio: '2025-01-01T00:00:00.000Z', fechaFin: '2025-12-31T00:00:00.000Z',
    estado: 'CERRADO', cerradoEn: '2026-01-02T10:00:00.000Z', cerradoPor: 'u1', asientoCierreId: 'asiento-cierre-2025',
  },
  {
    id: 'mes-2025-12', anio: 2025, mes: 12,
    fechaInicio: '2025-12-01T00:00:00.000Z', fechaFin: '2025-12-31T00:00:00.000Z',
    estado: 'CERRADO', cerradoEn: '2026-01-02T10:00:00.000Z', cerradoPor: 'u1', asientoCierreId: null,
  },
];

function sesion(rol: string | null, extra: Partial<UsuarioSesion> = {}): UsuarioSesion {
  return {
    id: 'u1', email: 'lectura@example.test', nombreCompleto: 'Usuario de consulta',
    esSuperadmin: false, rol, empresaId: 'empresa-prueba',
    permisosExtra: { vigente: false, expiraEn: null },
    ...extra,
  };
}

describe('Pantalla de períodos contables — consulta y permisos', () => {
  let fixture: ComponentFixture<PeriodosComponent>;
  let http: HttpTestingController;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const texto = () => elemento().textContent ?? '';
  const botones = () => Array.from(elemento().querySelectorAll('button')).map((b) => (b.textContent ?? '').trim());

  async function montar(usuario: UsuarioSesion, respuesta: PeriodoItem[] = periodosPrueba): Promise<void> {
    const empresaCambiando = new Subject<void>();
    TestBed.configureTestingModule({
      imports: [PeriodosComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            usuario: signal(usuario),
            empresaCambiando$: empresaCambiando.asObservable(),
          },
        },
        { provide: RelojService, useValue: { ahora: () => Date.now() } },
      ],
    });

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PeriodosComponent);
    fixture.detectChanges();

    const req = http.expectOne(`${API_URL}/periodos`);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.keys()).toEqual([]);
    req.flush(respuesta);
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function expandirTodosLosAnios(): Promise<void> {
    const botonesExpandir = Array.from(elemento().querySelectorAll<HTMLButtonElement>('button[title="Ver meses"]'));
    for (const boton of botonesExpandir) boton.click();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  afterEach(() => {
    http?.verify();
    TestBed.resetTestingModule();
  });

  it('LECTURA consulta GET /periodos al abrir y visualiza años y estados devueltos por el servidor', async () => {
    await montar(sesion('LECTURA'));

    expect(texto()).toContain('Períodos contables');
    expect(texto()).toContain('Año 2026');
    expect(texto()).toContain('Año 2025');
    expect(texto()).toContain('Año abierto');
    expect(texto()).toContain('Año cerrado');
    expect(fixture.componentInstance.cargando()).toBe(false);
    expect(fixture.componentInstance.periodos()).toHaveLength(4);
  });

  it('LECTURA puede expandir los años y consultar los meses, fechas y estados', async () => {
    await montar(sesion('LECTURA'));
    await expandirTodosLosAnios();

    expect(texto()).toContain('Enero');
    expect(texto()).toContain('Diciembre');
    expect(texto()).toContain('01/01/2026 al 31/01/2026');
    expect(texto()).toContain('01/12/2025 al 31/12/2025');
    expect(texto()).toContain('Abierto');
    expect(texto()).toContain('Cerrado');
  });

  it('LECTURA no ve acciones para cerrar o reabrir años ni meses, y la consulta no envía escrituras', async () => {
    await montar(sesion('LECTURA'));
    await expandirTodosLosAnios();

    expect(fixture.componentInstance.puedeCerrar()).toBe(false);
    expect(fixture.componentInstance.puedeReabrir()).toBe(false);
    expect(botones().some((b) => /^Cerrar año/.test(b))).toBe(false);
    expect(botones().some((b) => /^Cerrar mes$/.test(b))).toBe(false);
    expect(botones().some((b) => /^Reabrir/.test(b))).toBe(false);
    http.expectNone((r) => r.method !== 'GET');
  });

  it('CONTADOR conserva las acciones de cierre autorizadas, sin obtener permiso de reapertura', async () => {
    await montar(sesion('CONTADOR'));

    expect(fixture.componentInstance.puedeCerrar()).toBe(true);
    expect(fixture.componentInstance.puedeReabrir()).toBe(false);
    expect(botones()).toContain('Cerrar año 2026');
    expect(botones().some((b) => /^Reabrir/.test(b))).toBe(false);

    await expandirTodosLosAnios();
    expect(botones()).toContain('Cerrar mes');
    expect(botones().some((b) => /^Reabrir/.test(b))).toBe(false);
    http.expectNone((r) => r.method !== 'GET');
  });

  it('SUPERADMIN conserva la posibilidad de reabrir períodos cerrados', async () => {
    await montar(sesion(null, { esSuperadmin: true }));

    expect(fixture.componentInstance.puedeCerrar()).toBe(true);
    expect(fixture.componentInstance.puedeReabrir()).toBe(true);
    expect(botones()).toContain('Reabrir año');

    await expandirTodosLosAnios();
    expect(botones()).toContain('Reabrir');
    http.expectNone((r) => r.method !== 'GET');
  });

  it('muestra el error del servidor cuando LECTURA no puede consultar los períodos', async () => {
    const empresaCambiando = new Subject<void>();
    TestBed.configureTestingModule({
      imports: [PeriodosComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { usuario: signal(sesion('LECTURA')), empresaCambiando$: empresaCambiando.asObservable() } },
        { provide: RelojService, useValue: { ahora: () => Date.now() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PeriodosComponent);
    fixture.detectChanges();

    http.expectOne(`${API_URL}/periodos`).flush(
      { message: 'No tienes permiso para consultar períodos' },
      { status: 403, statusText: 'Forbidden' },
    );
    fixture.detectChanges();

    expect(texto()).toContain('Tu rol no tiene permiso para esta operación');
    expect(fixture.componentInstance.periodos()).toEqual([]);
    expect(fixture.componentInstance.cargando()).toBe(false);
  });
});

describe('Pantalla de períodos contables — cierre y reapertura sin asiento de cierre', () => {
  let fixture: ComponentFixture<PeriodosComponent>;
  let http: HttpTestingController;
  const elemento = () => fixture.nativeElement as HTMLElement;
  const texto = () => elemento().textContent ?? '';
  const anual = (anio: number, estado: 'ABIERTO' | 'CERRADO', asientoCierreId: string | null): PeriodoItem => ({
    id: `anual-${anio}`, anio, mes: null,
    fechaInicio: `${anio}-01-01T00:00:00.000Z`, fechaFin: `${anio}-12-31T00:00:00.000Z`,
    estado, cerradoEn: estado === 'CERRADO' ? '2027-01-02T10:00:00.000Z' : null, cerradoPor: estado === 'CERRADO' ? 'u1' : null, asientoCierreId,
  });

  async function montar(usuario: UsuarioSesion, datos: PeriodoItem[]): Promise<void> {
    const empresaCambiando = new Subject<void>();
    TestBed.configureTestingModule({
      imports: [PeriodosComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: AuthService, useValue: { usuario: signal(usuario), empresaCambiando$: empresaCambiando.asObservable() } },
        { provide: RelojService, useValue: { ahora: () => Date.now() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PeriodosComponent);
    fixture.detectChanges();
    http.expectOne(`${API_URL}/periodos`).flush(datos);
    await fixture.whenStable();
    fixture.detectChanges();
  }
  afterEach(() => { http?.verify(); TestBed.resetTestingModule(); });

  it('indica «Sin asiento de cierre» solo en los años cerrados que no tienen asiento de cierre', async () => {
    await montar(sesion('LECTURA'), [anual(2027, 'ABIERTO', null), anual(2026, 'CERRADO', null), anual(2025, 'CERRADO', 'asiento-cierre-2025')]);
    expect(elemento().querySelectorAll('[data-testid="anio-sin-asiento"]')).toHaveLength(1);
    expect(texto()).toContain('Sin asiento de cierre');
  });

  it('no muestra la indicación en años abiertos ni en años cerrados con asiento de cierre', async () => {
    await montar(sesion('LECTURA'), [anual(2027, 'ABIERTO', null), anual(2025, 'CERRADO', 'asiento-cierre-2025')]);
    expect(elemento().querySelectorAll('[data-testid="anio-sin-asiento"]')).toHaveLength(0);
  });

  it('cerrar un año sin resultados: envía la solicitud, acepta asientoCierreId nulo y muestra que se cerró sin asiento', async () => {
    await montar(sesion('CONTADOR'), [anual(2026, 'ABIERTO', null)]);
    const c = fixture.componentInstance;
    c.abrirModalCerrarAnual(anual(2026, 'ABIERTO', null));
    fixture.detectChanges();
    expect(texto()).toContain('se cierra sin asiento de cierre'); // el modal advierte esta posibilidad
    c.confirmacionTexto.set('CERRAR 2026');
    c.confirmar();
    const req = http.expectOne(`${API_URL}/periodos/cerrar`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ anio: 2026 });
    const mensaje = 'Ejercicio 2026 cerrado sin asiento de cierre: no había ingresos ni gastos con saldo neto pendiente que cancelar.';
    req.flush({ mensaje, asientoCierreId: null, utilidad: 0, sinAsiento: true });
    http.expectOne(`${API_URL}/periodos`).flush([anual(2027, 'ABIERTO', null), anual(2026, 'CERRADO', null)]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(c.mensajeExito()).toBe(mensaje);
    expect(texto()).toContain('cerrado sin asiento de cierre');
    expect(c.errorModal()).toBeNull();
    expect(elemento().querySelectorAll('[data-testid="anio-sin-asiento"]')).toHaveLength(1);
  });

  it('cerrar un año con resultados sigue mostrando el mensaje normal del servidor (con asiento de cierre)', async () => {
    await montar(sesion('CONTADOR'), [anual(2026, 'ABIERTO', null)]);
    const c = fixture.componentInstance;
    c.abrirModalCerrarAnual(anual(2026, 'ABIERTO', null));
    c.confirmacionTexto.set('CERRAR 2026');
    c.confirmar();
    http.expectOne(`${API_URL}/periodos/cerrar`).flush({ mensaje: 'Ejercicio 2026 cerrado correctamente. Utilidad: $600.00', asientoCierreId: 'asiento-1', utilidad: 600, sinAsiento: false });
    http.expectOne(`${API_URL}/periodos`).flush([anual(2026, 'CERRADO', 'asiento-1')]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(c.mensajeExito()).toBe('Ejercicio 2026 cerrado correctamente. Utilidad: $600.00');
    expect(elemento().querySelectorAll('[data-testid="anio-sin-asiento"]')).toHaveLength(0);
  });

  it('reabrir un año cerrado sin asiento: acepta asientoReversionId nulo y muestra que no se registró reversión', async () => {
    await montar(sesion(null, { esSuperadmin: true }), [anual(2026, 'CERRADO', null)]);
    const c = fixture.componentInstance;
    c.abrirModalReabrirAnual(anual(2026, 'CERRADO', null));
    fixture.detectChanges();
    expect(texto()).toContain('se reabre sin reversión');
    c.confirmacionTexto.set('REABRIR 2026');
    c.motivoReapertura.set('Se detectaron movimientos pendientes');
    c.confirmar();
    const req = http.expectOne(`${API_URL}/periodos/reabrir`);
    expect(req.request.body).toEqual({ anio: 2026, motivo: 'Se detectaron movimientos pendientes' });
    const mensaje = 'Ejercicio 2026 reabierto correctamente. Estaba cerrado sin asiento de cierre (no había resultados pendientes), por lo que no se registró reversión.';
    req.flush({ mensaje, asientoReversionId: null, sinAsientoCierre: true });
    http.expectOne(`${API_URL}/periodos`).flush([anual(2026, 'ABIERTO', null)]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(c.mensajeExito()).toBe(mensaje);
    expect(c.errorModal()).toBeNull();
  });

  it('reabrir un año con asiento de cierre muestra el mensaje de reversión (sinAsientoCierre = false)', async () => {
    await montar(sesion(null, { esSuperadmin: true }), [anual(2026, 'CERRADO', 'asiento-1')]);
    const c = fixture.componentInstance;
    c.abrirModalReabrirAnual(anual(2026, 'CERRADO', 'asiento-1'));
    c.confirmacionTexto.set('REABRIR 2026');
    c.motivoReapertura.set('Se detectaron movimientos pendientes');
    c.confirmar();
    const mensaje = 'Ejercicio 2026 reabierto correctamente. Reversión del cierre registrada como asiento nuevo.';
    http.expectOne(`${API_URL}/periodos/reabrir`).flush({ mensaje, asientoReversionId: 'rev-1', sinAsientoCierre: false });
    http.expectOne(`${API_URL}/periodos`).flush([anual(2026, 'ABIERTO', null)]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(c.mensajeExito()).toBe(mensaje);
  });

  it('contrato tipado del servicio: sinAsiento y sinAsientoCierre son booleanos obligatorios y los identificadores admiten null', async () => {
    await montar(sesion('CONTADOR'), [anual(2026, 'ABIERTO', null)]);
    const servicio = TestBed.inject(PeriodosService);
    let cierre: boolean | undefined; let idCierre: string | null | undefined; let reversion: string | null | undefined; let sinAsientoCierre: boolean | undefined;
    servicio.cerrar(2026).subscribe((r) => { const a: boolean = r.sinAsiento; const b: string | null = r.asientoCierreId; cierre = a; idCierre = b; });
    http.expectOne(`${API_URL}/periodos/cerrar`).flush({ mensaje: 'ok', asientoCierreId: null, utilidad: 0, sinAsiento: true });
    servicio.reabrir(2026, 'Motivo de prueba suficiente').subscribe((r) => { const a: boolean = r.sinAsientoCierre; const b: string | null = r.asientoReversionId; sinAsientoCierre = a; reversion = b; });
    http.expectOne(`${API_URL}/periodos/reabrir`).flush({ mensaje: 'ok', asientoReversionId: null, sinAsientoCierre: true });
    expect([cierre, idCierre, sinAsientoCierre, reversion]).toEqual([true, null, true, null]);
  });

  it('un 409 por resultados pendientes al reabrir sin asiento se muestra en el modal con las cuentas y saldos', async () => {
    await montar(sesion(null, { esSuperadmin: true }), [anual(2026, 'CERRADO', null)]);
    const c = fixture.componentInstance;
    c.abrirModalReabrirAnual(anual(2026, 'CERRADO', null));
    c.confirmacionTexto.set('REABRIR 2026');
    c.motivoReapertura.set('Se detectaron movimientos pendientes');
    c.confirmar();
    const detalle = 'El período 2026 está CERRADO sin asiento de cierre pero tiene resultados pendientes a su fecha de cierre (4.1.01 Ventas: 1000.00). No se puede reabrir automáticamente: requiere análisis manual.';
    http.expectOne(`${API_URL}/periodos/reabrir`).flush({ message: detalle }, { status: 409, statusText: 'Conflict' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(c.errorModal()).toContain('4.1.01 Ventas: 1000.00');
    expect(c.mensajeExito()).toBeNull();
  });
});
