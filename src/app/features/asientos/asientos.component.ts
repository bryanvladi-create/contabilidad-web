import { ActivatedRoute, RouterLink } from '@angular/router';
import { formatearFechaCalendario } from '../../shared/fecha-calendario';
import { esFechaIso } from '../../shared/rango-rapido.component';
import { CuentaPickerComponent } from './cuenta-picker.component';
import { formatNumber } from '@angular/common';
import { LOCALE_ID } from '@angular/core';
import { EsqueletoComponent } from '../../shared/esqueleto.component';
import {
  AfterViewChecked,
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { puedeEditar } from '../../core/permisos.util';
import { RelojService } from '../../core/reloj.service';
import { PlanCuenta, PlanCuentasService } from '../plan-cuentas/plan-cuentas.service';
import { ReportesService } from '../reportes/reportes.service';
import { ClientesService } from '../clientes/clientes.service';
import { ProveedoresService } from '../proveedores/proveedores.service';
import {
  TerceroOpcion,
  TerceroPickerComponent,
  TerceroSeleccion,
} from './tercero-picker.component';
import {
  Asiento,
  AsientosService,
  AuditorNota,
  LineaNueva,
  NuevoAsientoReemplazo,
  PrefillAsientoBanco,
  TipoOperacion,
  validarPrefillBanco,
} from './asientos.service';
import {
  GuiaEspecial,
  guiaParaOperacion,
  indicacionesAsiento,
  ladoConImporte,
  orientarCuentas,
  pistaCuenta,
} from './orientacion-asiento';

const TOLERANCIA_CENTAVOS = 0;
const MAX_NOTA_CHARS = 2000;

type FiltroRevisado = 'todos' | 'no-revisados' | 'revisados';

interface SaldoAjuste {
  id: string;
  codigo: string;
  nombre: string;
  saldo: number;
  debe: number;
  haber: number;
  ajustado: number;
  puedeSaldar: boolean;
}

function hoyISO(): string {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
}

function aCentavos(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

type LineaForm = FormGroup<{
  cuentaId: FormControl<string>;
  debe: FormControl<number>;
  haber: FormControl<number>;
  detalle: FormControl<string>;
  clienteId: FormControl<string>;
  proveedorId: FormControl<string>;
}>;

export interface LineaValores {
  cuentaId: string;
  debeCentavos: number;
  haberCentavos: number;
  debe: number;
  haber: number;
  detalle: string;
  clienteId?: string;
  proveedorId?: string;
}

interface ValoresForm {
  fecha: string;
  glosa: string;
  tipoOperacion: '' | TipoOperacion;
  lineas: LineaValores[];
}

type ModalAcciones =
  | { tipo: 'ninguno' }
  | { tipo: 'anular'; asiento: Asiento }
  | { tipo: 'reemplazar'; asiento: Asiento };

@Component({
  selector: 'app-asientos',
  imports: [RouterLink, CuentaPickerComponent, EsqueletoComponent, ReactiveFormsModule, FormsModule, TerceroPickerComponent, NgTemplateOutlet],
  templateUrl: './asientos.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AsientosComponent implements AfterViewInit, AfterViewChecked {
  private readonly api = inject(AsientosService);
  private readonly reportesApi = inject(ReportesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly planCuentasApi = inject(PlanCuentasService);
  private readonly clientesApi = inject(ClientesService);
  private readonly proveedoresApi = inject(ProveedoresService);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly asientos = signal<Asiento[]>([]);
  readonly cuentas = signal<PlanCuenta[]>([]);
  readonly cargando = signal(true);
  readonly errorCarga = signal<string | null>(null);
  readonly guardando = signal(false);
  readonly guardandoBorrador = signal(false);
  readonly errorForm = signal<string | null>(null);
  readonly exito = signal<string | null>(null);
  readonly exportando = signal(false);

  /** F6 — terceros activos (clientes + proveedores) para el picker unificado. */
  readonly terceros = signal<TerceroOpcion[]>([]);

  readonly fechaDesde = signal<string | null>(null);
  readonly fechaHasta = signal<string | null>(null);
  readonly hayFiltroFecha = computed(
    () => this.fechaDesde() !== null || this.fechaHasta() !== null,
  );

  readonly filtroRevisado = signal<FiltroRevisado>('todos');

  private readonly notasPorAsiento = signal<Map<string, AuditorNota[]>>(new Map());
  private readonly notasCargando = signal<Set<string>>(new Set());
  private readonly notaTexto = signal<Map<string, string>>(new Map());
  readonly guardandoNota = signal<string | null>(null);
  readonly marcardoRevisado = signal<string | null>(null);
  readonly errorNotas = signal<string | null>(null);

  /** Notas de auditoría y revisión de asientos: solo auditores (el permiso temporal de edición no las habilita). */
  readonly puedeEscribirNotas = computed(() => puedeEditar(this.auth.usuario(), 'asientos.notas', this.reloj.ahora()));

  readonly confirmandoId = signal<string | null>(null);
  readonly eliminandoId = signal<string | null>(null);
  readonly asientoAEliminar = signal<Asiento | null>(null);
  readonly errorEliminar = signal<string | null>(null);

  readonly asientoAEditar = signal<Asiento | null>(null);
  readonly formEditar = signal<{ fecha: string; glosa: string; tipoOperacion: '' | TipoOperacion; lineas: LineaValores[] }>({
    fecha: '',
    glosa: '',
    tipoOperacion: '',
    lineas: [],
  });
  readonly guardandoEditar = signal(false);
  readonly errorEditar = signal<string | null>(null);

  private readonly expandidos = signal<Set<string>>(new Set());

  readonly cuentasMovimiento = computed(() =>
    this.cuentas().filter((c) => c.aceptaMovimiento !== false && c.activo),
  );

  private readonly ruta = inject(ActivatedRoute, { optional: true });
  readonly visitaAsiento = signal<{
    numero: string;
    fecha: string;
    origen?: 'formulario-103' | 'activos-fijos';
    mayor?: { cuenta: string; desde: string; hasta: string; centroCosto: string | null };
  } | null>(null);

  readonly puedeCrear = computed(() => puedeEditar(this.auth.usuario(), 'asientos.crear', this.reloj.ahora()));

  /** Anular un asiento confirmado (POST /asientos/:id/reemplazar). */
  readonly puedeReemplazar = computed(() => puedeEditar(this.auth.usuario(), 'asientos.reemplazar', this.reloj.ahora()));

  /** Confirmar, editar y eliminar borradores (ADMIN o CONTADOR en el servidor). */
  readonly puedeConfirmarEliminar = computed(() => puedeEditar(this.auth.usuario(), 'asientos.gestionar', this.reloj.ahora()));

  readonly mostrarHistorico = signal(false);

  readonly asientosFiltrados = computed(() => {
    let lista = this.asientos();
    const visita = this.visitaAsiento();

    if (!this.mostrarHistorico() && (!visita || visita.mayor)) {
      lista = lista.filter(
        (a) => a.estado !== 'ANULADO' && a.origen !== 'REVERSION',
      );
    }

    if (visita) lista = lista.filter((asiento) => String(asiento.numero) === visita.numero);

    const filtro = this.filtroRevisado();
    if (filtro === 'revisados') {
      lista = lista.filter((a) => a.revisado === true);
    } else if (filtro === 'no-revisados') {
      lista = lista.filter((a) => a.revisado !== true);
    }

    return lista;
  });

  readonly form = this.fb.group({
    fecha: [hoyISO(), Validators.required],
    glosa: ['', [Validators.required, Validators.maxLength(500)]],
    tipoOperacion: ['' as '' | TipoOperacion],
    lineas: this.fb.array<LineaForm>([this.lineaVacia(), this.lineaVacia()]),
  });

  private readonly valores = signal<ValoresForm>(this.snapshot());

  readonly claseAsiento = signal<'MANUAL' | 'APERTURA' | 'AJUSTE'>('MANUAL');
  readonly guiaEspecial = signal<GuiaEspecial>('');
  readonly saldosAjuste = signal<{ clave: string; filas: SaldoAjuste[] } | null>(null);
  readonly consultandoAjuste = signal(false);
  readonly errorAjuste = signal<string | null>(null);
  private solicitudAjuste = 0;
  private readonly datosAjuste = computed(() => {
    const { fecha, lineas } = this.valores();
    const cuentas = new Map<string, { debe: number; haber: number; lineas: number }>();
    for (const linea of lineas) {
      if (!linea.cuentaId) continue;
      const saldo = cuentas.get(linea.cuentaId) ?? { debe: 0, haber: 0, lineas: 0 };
      cuentas.set(linea.cuentaId, { debe: saldo.debe + linea.debeCentavos, haber: saldo.haber + linea.haberCentavos, lineas: saldo.lineas + 1 });
    }
    return { fecha, cuentas, clave: JSON.stringify([fecha, [...cuentas]]) };
  });
  readonly vistaAjuste = computed(() => {
    const datos = this.saldosAjuste();
    return datos?.clave === this.datosAjuste().clave ? datos.filas : null;
  });
  readonly puedeConsultarAjuste = computed(() => {
    const { fecha, cuentas } = this.datosAjuste();
    return esFechaIso(fecha) && cuentas.size > 0 && cuentas.size <= 100 && !this.consultandoAjuste();
  });
  private readonly cuentasParaCrear = computed(() =>
    this.claseAsiento() === 'APERTURA'
      ? this.cuentasMovimiento().filter(c => ['ACTIVO', 'PASIVO', 'PATRIMONIO'].includes(c.tipo))
      : this.cuentasMovimiento(),
  );
  private readonly guiaCrear = computed(() => guiaParaOperacion(this.valores().tipoOperacion, this.guiaEspecial()));
  readonly indicacionesCrear = computed(() => indicacionesAsiento(this.guiaCrear()));
  private readonly opcionesCrear = computed(() => orientarCuentas(this.cuentasParaCrear(), this.guiaCrear()));
  private readonly opcionesEditar = computed(() =>
    orientarCuentas(this.cuentasMovimiento(), guiaParaOperacion(this.formEditar().tipoOperacion)),
  );

  private readonly cuentasPorId = computed(() => {
    const map = new Map<string, PlanCuenta>();
    for (const c of this.cuentas()) map.set(c.id, c);
    return map;
  });

  readonly totales = computed(() => {
    const lineas = this.valores().lineas ?? [];
    let debeCentavos = 0;
    let haberCentavos = 0;
    for (const l of lineas) {
      debeCentavos += l.debeCentavos;
      haberCentavos += l.haberCentavos;
    }
    const diferenciaCentavos = debeCentavos - haberCentavos;
    const hayMontos = debeCentavos !== 0 || haberCentavos !== 0;
    return {
      debeCentavos,
      haberCentavos,
      debe: debeCentavos / 100,
      haber: haberCentavos / 100,
      diferencia: Math.abs(diferenciaCentavos) / 100,
      cuadra: hayMontos && Math.abs(diferenciaCentavos) <= TOLERANCIA_CENTAVOS,
    };
  });

  readonly pendientesAsiento = computed(() => {
    const valores = this.valores();
    const pendientes: string[] = [];
    const totales = this.totales();
    if (!valores.fecha) pendientes.push('Indica la fecha del asiento.');
    if (!valores.glosa.trim()) pendientes.push('Escribe la glosa.');
    else if (valores.glosa.length > 500) pendientes.push('La glosa admite hasta 500 caracteres.');
    if (valores.lineas.length < 2) pendientes.push('Agrega al menos dos líneas.');
    for (const [i, linea] of valores.lineas.entries()) {
      const problema = !linea.cuentaId ? 'Selecciona la cuenta' : this.errorLinea(i);
      if (problema) pendientes.push(`Línea ${i + 1} · ${problema}.`);
    }
    if (totales.diferencia) {
      const lado = totales.debeCentavos > totales.haberCentavos ? 'Haber' : 'Debe';
      pendientes.push(`Faltan USD ${this.monto(totales.diferencia)} en el ${lado}.`);
    }
    return pendientes;
  });

  readonly puedeGuardar = computed(() => this.pendientesAsiento().length === 0 && this.totales().cuadra);

  readonly modalAcciones = signal<ModalAcciones>({ tipo: 'ninguno' });
  readonly motivoAnulacion = signal('');
  readonly errorModal = signal<string | null>(null);
  readonly guardandoModal = signal(false);

  readonly formReemplazo = signal<{
    fecha: string;
    glosa: string;
    lineas: LineaValores[];
  }>({ fecha: '', glosa: '', lineas: [] });

  readonly totalesReemplazo = computed(() => {
    const lineas = this.formReemplazo().lineas ?? [];
    let debeCentavos = 0;
    let haberCentavos = 0;
    for (const l of lineas) {
      debeCentavos += l.debeCentavos;
      haberCentavos += l.haberCentavos;
    }
    const diferenciaCentavos = debeCentavos - haberCentavos;
    const hayMontos = debeCentavos !== 0 || haberCentavos !== 0;
    return {
      debeCentavos,
      haberCentavos,
      debe: debeCentavos / 100,
      haber: haberCentavos / 100,
      diferencia: Math.abs(diferenciaCentavos) / 100,
      cuadra: hayMontos && Math.abs(diferenciaCentavos) <= TOLERANCIA_CENTAVOS,
    };
  });

  readonly totalesEditar = computed(() => {
    const lineas = this.formEditar().lineas ?? [];
    let debeCentavos = 0;
    let haberCentavos = 0;
    for (const l of lineas) {
      debeCentavos += l.debeCentavos;
      haberCentavos += l.haberCentavos;
    }
    const diferenciaCentavos = debeCentavos - haberCentavos;
    const hayMontos = debeCentavos !== 0 || haberCentavos !== 0;
    return {
      debeCentavos,
      haberCentavos,
      debe: debeCentavos / 100,
      haber: haberCentavos / 100,
      diferencia: Math.abs(diferenciaCentavos) / 100,
      cuadra: hayMontos && Math.abs(diferenciaCentavos) <= TOLERANCIA_CENTAVOS,
    };
  });

  readonly puedeConfirmarModal = computed(() => {
    const m = this.modalAcciones();
    if (m.tipo === 'ninguno') return false;
    if (this.guardandoModal()) return false;
    if (this.motivoAnulacion().trim().length < 10) return false;

    if (m.tipo === 'reemplazar') {
      const f = this.formReemplazo();
      if (!f.fecha || !f.glosa.trim()) return false;
      if (f.lineas.length < 2) return false;
      if (!this.totalesReemplazo().cuadra) return false;
      for (const l of f.lineas) {
        if (!l.cuentaId) return false;
        if (l.debeCentavos > 0 && l.haberCentavos > 0) return false;
        if (l.debeCentavos === 0 && l.haberCentavos === 0) return false;
        if (l.clienteId && l.proveedorId) return false;
      }
    }
    return true;
  });

  readonly puedeGuardarEditar = computed(() => {
    const a = this.asientoAEditar();
    if (!a) return false;
    if (this.guardandoEditar()) return false;
    const f = this.formEditar();
    if (!f.fecha || !f.glosa.trim()) return false;
    if (f.lineas.length < 2) return false;
    if (!this.totalesEditar().cuadra) return false;
    for (const l of f.lineas) {
      if (!l.cuentaId) return false;
      if (l.debeCentavos > 0 && l.haberCentavos > 0) return false;
      if (l.debeCentavos === 0 && l.haberCentavos === 0) return false;
      if (l.clienteId && l.proveedorId) return false;
    }
    return true;
  });

  /** Asiento iniciado desde un movimiento pendiente de la conciliación bancaria (solo precarga el formulario). */
  readonly prefillBanco = signal<PrefillAsientoBanco | null>(null);

  constructor() {
    this.aplicarPrefillBanco();
    const params = this.ruta?.snapshot.queryParamMap;
    if (!this.prefillBanco() && this.puedeCrear()) {
      const operacion = params?.get('prepararVenta') === '1' ? 'VENTA' :
        params?.get('prepararCompra') === '1' ? 'COMPRA' : null;
      if (operacion) {
        this.form.controls.tipoOperacion.setValue(operacion);
        this.valores.set(this.snapshot());
      }
    }
    if (!this.prefillBanco() && params?.get('prepararAjuste') === '1') {
      const cuentaAjuste = params.get('ajusteCuenta') ?? '';
      const fechaAjuste = params.get('ajusteFecha');
      this.claseAsiento.set('AJUSTE');
      if (esFechaIso(fechaAjuste)) this.form.controls.fecha.setValue(fechaAjuste);
      if (/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(cuentaAjuste)) this.lineas.at(0).controls.cuentaId.setValue(cuentaAjuste);
      this.valores.set(this.snapshot());
    }
    const numero = params?.get('numero');
    const fecha = params?.get('fechaAsiento') ?? null;
    const cuenta = params?.get('cuenta');
    const desde = params?.get('desde') ?? null;
    const hasta = params?.get('hasta') ?? null;
    if (numero && /^\d+$/.test(numero) && esFechaIso(fecha)) {
      if (cuenta && esFechaIso(desde) && esFechaIso(hasta)) {
        this.visitaAsiento.set({ numero, fecha, mayor: { cuenta, desde, hasta, centroCosto: params?.get('centroCosto') ?? null } });
      } else {
        const origen = params?.get('origen');
        if (origen === 'formulario-103' || origen === 'activos-fijos') this.visitaAsiento.set({ numero, fecha, origen });
      }
      if (this.visitaAsiento()) {
        this.fechaDesde.set(fecha);
        this.fechaHasta.set(fecha);
      }
    }
    this.cargarAsientos();
    this.cargarCuentas();
    this.cargarTerceros();

    this.form.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.valores.set(this.snapshot()));

    this.auth.empresaCambiando$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.limpiarVistaAjuste();
      if (this.claseAsiento() === 'AJUSTE') this.resetFormulario();
      this.visitaAsiento.set(null);
      this.fechaDesde.set(null);
      this.fechaHasta.set(null);
      this.filtroRevisado.set('todos');
      this.notasPorAsiento.set(new Map());
      this.notaTexto.set(new Map());
      this.cargarAsientos();
      this.cargarCuentas();
      this.cargarTerceros();
    });
  }

  ngAfterViewInit(): void {
    setTimeout(() => this.recalcular());
  }

  ngAfterViewChecked(): void {
    const actual = this.snapshot();
    const previo = this.valores();
    if (this.snapshotDifiere(actual, previo)) {
      this.valores.set(actual);
    }
  }

  get lineas() {
    return this.form.controls.lineas;
  }

  onFechaDesdeChange(event: Event): void {
    const v = (event.target as HTMLInputElement).value;
    this.fechaDesde.set(v || null);
    this.cargarAsientos();
  }

  onFechaHastaChange(event: Event): void {
    const v = (event.target as HTMLInputElement).value;
    this.fechaHasta.set(v || null);
    this.cargarAsientos();
  }

  limpiarFiltros(): void {
    this.fechaDesde.set(null);
    this.fechaHasta.set(null);
    this.cargarAsientos();
  }

  onFiltroRevisadoChange(event: Event): void {
    const v = (event.target as HTMLSelectElement).value as FiltroRevisado;
    this.filtroRevisado.set(v);
  }

  recalcular(): void {
    this.valores.set(this.snapshot());
  }

  private snapshot(): ValoresForm {
    const raw = this.form.getRawValue();
    return {
      fecha: raw.fecha,
      glosa: raw.glosa,
      tipoOperacion: raw.tipoOperacion,
      lineas: raw.lineas.map((l) => ({
        cuentaId: l.cuentaId,
        debeCentavos: aCentavos(l.debe),
        haberCentavos: aCentavos(l.haber),
        debe: Number(l.debe) || 0,
        haber: Number(l.haber) || 0,
        detalle: l.detalle,
        clienteId: l.clienteId || undefined,
        proveedorId: l.proveedorId || undefined,
      })),
    };
  }

  private snapshotDifiere(a: ValoresForm, b: ValoresForm): boolean {
    if (a.fecha !== b.fecha || a.glosa !== b.glosa || a.tipoOperacion !== b.tipoOperacion) return true;
    if (a.lineas.length !== b.lineas.length) return true;
    for (let i = 0; i < a.lineas.length; i++) {
      const x = a.lineas[i];
      const y = b.lineas[i];
      if (
        x.cuentaId !== y.cuentaId ||
        x.debeCentavos !== y.debeCentavos ||
        x.haberCentavos !== y.haberCentavos ||
        x.detalle !== y.detalle ||
        (x.clienteId ?? '') !== (y.clienteId ?? '') ||
        (x.proveedorId ?? '') !== (y.proveedorId ?? '')
      ) {
        return true;
      }
    }
    return false;
  }

  private lineaVacia(): LineaForm {
    return this.fb.group({
      cuentaId: ['', Validators.required],
      debe: [0],
      haber: [0],
      detalle: [''],
      clienteId: [''],
      proveedorId: [''],
    });
  }

  agregarLinea(): void {
    this.lineas.push(this.lineaVacia());
    this.recalcular();
  }

  quitarLinea(i: number): void {
    if (this.lineas.length <= 2) return;
    this.lineas.removeAt(i);
    this.recalcular();
  }

  opcionesCuentaCrear(indice: number) {
    const lado = this.ladoLinea(this.valores().lineas[indice]);
    return this.opcionesCrear()[lado ?? 'todas'];
  }

  opcionesCuentaEditar(linea: LineaValores) {
    return this.opcionesEditar()[this.ladoLinea(linea) ?? 'todas'];
  }

  pistaCuentaCrear(indice: number): string | null {
    return this.pistaCuentaLinea(this.valores().lineas[indice]);
  }

  pistaCuentaLinea(linea: LineaValores | undefined): string | null {
    const cuenta = linea && this.cuentasPorId().get(linea.cuentaId);
    return cuenta ? pistaCuenta(cuenta, this.ladoLinea(linea)) : null;
  }

  private ladoLinea(linea: LineaValores | undefined) {
    return linea ? ladoConImporte(linea.debeCentavos, linea.haberCentavos) : null;
  }

  errorLinea(i: number): string | null {
    const l = this.lineas.at(i);
    if (!l) return null;
    const v = l.getRawValue();
    const debe = aCentavos(v.debe);
    const haber = aCentavos(v.haber);

    if (v.clienteId && v.proveedorId) {
      return 'Una línea no puede tener cliente y proveedor a la vez';
    }
    if (!v.cuentaId && (debe > 0 || haber > 0)) return 'Falta seleccionar la cuenta';
    if (debe < 0 || haber < 0) return 'Ingresa un importe positivo';
    if (debe > 0 && haber > 0) return 'Una linea no puede tener Debe y Haber a la vez';
    if (debe === 0 && haber === 0 && v.cuentaId) return 'Falta un monto en Debe o en Haber';
    return null;
  }

  // ===========================================================================
  // CREAR — con opción BORRADOR o CONFIRMADO
  // ===========================================================================

  /** Form submit por defecto (Enter en un input). Crea CONFIRMADO. */
  guardar(): void {
    this.guardarYConfirmar();
  }

  guardarComoBorrador(): void {
    this.ejecutarGuardar('BORRADOR');
  }

  guardarYConfirmar(): void {
    this.ejecutarGuardar('CONFIRMADO');
  }

  private ejecutarGuardar(estado: 'BORRADOR' | 'CONFIRMADO'): void {
    if (this.guardando() || this.guardandoBorrador()) return;
    this.errorForm.set(null);
    this.exito.set(null);

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      const glosa = this.form.controls.glosa.value;
      this.errorForm.set(
        !glosa?.trim() ? 'La glosa es obligatoria' : 'Revisa los campos obligatorios',
      );
      return;
    }

    const v = this.form.getRawValue();
    if (v.lineas.length < 2) {
      this.errorForm.set('Un asiento necesita al menos 2 lineas');
      return;
    }

    for (let i = 0; i < v.lineas.length; i++) {
      const err = this.errorLinea(i);
      if (err) {
        this.errorForm.set(`Linea ${i + 1}: ${err}`);
        return;
      }
    }

    const t = this.totales();
    if (!t.cuadra) {
      this.errorForm.set(`El asiento no cuadra: diferencia de ${t.diferencia.toFixed(2)}`);
      return;
    }

    const detalles: LineaNueva[] = v.lineas.map((l) => {
      const debe = Number(l.debe) || 0;
      const haber = Number(l.haber) || 0;
      return {
        cuentaId: l.cuentaId,
        debe,
        haber,
        ...(l.detalle?.trim() && { detalle: l.detalle.trim() }),
        ...(l.clienteId && { clienteId: l.clienteId }),
        ...(l.proveedorId && { proveedorId: l.proveedorId }),
      };
    });

    if (estado === 'BORRADOR') {
      this.guardandoBorrador.set(true);
    } else {
      this.guardando.set(true);
    }

    this.api
      .crear({
        fecha: v.fecha,
        glosa: v.glosa.trim(),
        tipoOperacion: v.tipoOperacion || null,
        estado,
        detalles,
        ...(this.prefillBanco()
          ? { origen: 'CONCILIACION_BANCARIA' as const }
          : this.claseAsiento() !== 'MANUAL' ? { origen: this.claseAsiento() } : {}),
      })
      .subscribe({
        next: (asiento) => {
          if (estado === 'BORRADOR') {
            this.exito.set(
              `Asiento #${asiento.numero} guardado como BORRADOR. Revísalo y confírmalo cuando esté listo.`,
            );
          } else {
            this.exito.set(`Asiento #${asiento.numero} creado y confirmado.`);
          }
          this.resetFormulario();
          this.guardando.set(false);
          this.guardandoBorrador.set(false);
          this.cargarAsientos();
        },
        error: (err: HttpErrorResponse) => {
          this.errorForm.set(this.mensajeDeError(err, 'No se pudo crear el asiento'));
          this.guardando.set(false);
          this.guardandoBorrador.set(false);
        },
      });
  }

  /**
   * Lee el movimiento enviado por la conciliación (history.state) y precarga fecha, glosa y la línea del banco
   * con la dirección correcta; la contrapartida queda vacía para que la elija el usuario. Si los datos no son
   * válidos, no se precarga nada. El estado se borra del historial para que recargar no lo repita.
   */
  private aplicarPrefillBanco(): void {
    const crudo = typeof history !== 'undefined' ? history.state?.prefillAsientoBanco : undefined;
    if (crudo === undefined) return;
    try {
      history.replaceState({ ...history.state, prefillAsientoBanco: undefined }, '');
    } catch {
      /* sin acceso al historial: se ignora */
    }
    const p = validarPrefillBanco(crudo);
    if (!p) return;
    this.lineas.clear();
    const entra = p.tipo === 'CREDITO'; // el banco recibe dinero: Debe en la cuenta de banco
    const banco = this.lineaVacia();
    banco.patchValue({ cuentaId: p.cuentaId, debe: entra ? p.monto : 0, haber: entra ? 0 : p.monto });
    const contra = this.lineaVacia();
    contra.patchValue({ debe: entra ? 0 : p.monto, haber: entra ? p.monto : 0 });
    this.lineas.push(banco);
    this.lineas.push(contra);
    this.form.patchValue({ fecha: p.fecha, glosa: `Conciliación bancaria: ${p.descripcion}`.slice(0, 250) });
    this.prefillBanco.set(p);
    this.recalcular();
  }

  cambiarClaseAsiento(clase: 'MANUAL' | 'APERTURA' | 'AJUSTE'): void {
    this.claseAsiento.set(clase);
    this.guiaEspecial.set('');
    this.limpiarVistaAjuste();
    if (clase === 'APERTURA') {
      this.form.controls.tipoOperacion.setValue('');
    }
  }

  consultarVistaAjuste(): void {
    if (!this.puedeConsultarAjuste()) return;
    const { cuentas, fecha, clave } = this.datosAjuste();
    const solicitud = ++this.solicitudAjuste;
    this.consultandoAjuste.set(true);
    this.saldosAjuste.set(null);
    this.errorAjuste.set(null);
    this.reportesApi.saldosParaAjuste(fecha, [...cuentas.keys()]).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: saldos => {
        if (solicitud !== this.solicitudAjuste) return;
        this.consultandoAjuste.set(false);
        if (saldos.length !== cuentas.size) {
          this.errorAjuste.set('Revisa las cuentas seleccionadas. Algunas ya no están disponibles para esta empresa.');
          return;
        }
        this.saldosAjuste.set({ clave, filas: saldos.map(s => {
          const { debe, haber, lineas } = cuentas.get(s.id)!;
          const ajustado = (aCentavos(s.saldo) + debe - haber) / 100;
          return { ...s, debe: debe / 100, haber: haber / 100, ajustado, puedeSaldar: lineas === 1 && s.saldo !== 0 && ajustado !== 0 };
        }) });
      },
      error: err => {
        if (solicitud !== this.solicitudAjuste) return;
        this.consultandoAjuste.set(false);
        this.errorAjuste.set(this.mensajeDeError(err, 'No se pudieron consultar los saldos'));
      },
    });
  }

  prepararImporteParaSaldar(fila: SaldoAjuste): void {
    if (!fila.puedeSaldar || !this.vistaAjuste()?.includes(fila)) return;
    const linea = this.lineas.controls.find(l => l.controls.cuentaId.value === fila.id);
    if (!linea) return;
    linea.patchValue({ debe: Math.max(0, -fila.saldo), haber: Math.max(0, fila.saldo) });
    this.recalcular();
  }

  private limpiarVistaAjuste(): void {
    this.solicitudAjuste++;
    this.saldosAjuste.set(null);
    this.errorAjuste.set(null);
    this.consultandoAjuste.set(false);
  }

  descartarPrefillBanco(): void {
    this.prefillBanco.set(null);
    this.resetFormulario();
  }

  private resetFormulario(): void {
    this.limpiarVistaAjuste();
    this.prefillBanco.set(null);
    this.guiaEspecial.set('');
    this.claseAsiento.set('MANUAL');
    this.lineas.clear();
    this.lineas.push(this.lineaVacia());
    this.lineas.push(this.lineaVacia());
    this.form.patchValue({ fecha: hoyISO(), glosa: '', tipoOperacion: '' });
    this.recalcular();
  }

  private cargarAsientos(): void {
    this.cargando.set(true);
    this.errorCarga.set(null);
    this.api
      .listar({
        fechaDesde: this.fechaDesde(),
        fechaHasta: this.fechaHasta(),
      })
      .subscribe({
        next: (asientos) => {
          this.asientos.set(asientos);
          const visita = this.visitaAsiento();
          if (visita) {
            const asiento = asientos.find((fila) => String(fila.numero) === visita.numero);
            if (asiento) this.expandidos.set(new Set([asiento.id]));
          }
          this.cargando.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.errorCarga.set(this.mensajeDeError(err, 'No se pudo cargar el libro diario'));
          this.cargando.set(false);
        },
      });
  }

  private cargarCuentas(): void {
    this.planCuentasApi.listar().subscribe({
      next: (cuentas) => this.cuentas.set(cuentas),
      error: () => this.cuentas.set([]),
    });
  }

  private cargarTerceros(): void {
    this.clientesApi.listar().subscribe({
      next: (cs) => {
        const clientes: TerceroOpcion[] = cs
          .filter((c) => c.activo)
          .map((c) => ({
            id: c.id,
            tipo: 'CLIENTE' as const,
            tipoIdentificacion: c.tipoIdentificacion,
            identificacion: c.identificacion,
            razonSocial: c.razonSocial,
          }));
        this.terceros.update((prev) => [
          ...prev.filter((t) => t.tipo !== 'CLIENTE'),
          ...clientes,
        ]);
      },
      error: () => { /* silencioso */ },
    });

    this.proveedoresApi.listar().subscribe({
      next: (ps) => {
        const proveedores: TerceroOpcion[] = ps
          .filter((p) => p.activo)
          .map((p) => ({
            id: p.id,
            tipo: 'PROVEEDOR' as const,
            tipoIdentificacion: p.tipoIdentificacion,
            identificacion: p.identificacion,
            razonSocial: p.razonSocial,
          }));
        this.terceros.update((prev) => [
          ...prev.filter((t) => t.tipo !== 'PROVEEDOR'),
          ...proveedores,
        ]);
      },
      error: () => { /* silencioso */ },
    });
  }

  toggleExpandir(id: string): void {
    const yaEstaba = this.expandidos().has(id);
    this.expandidos.update((s) => {
      const copia = new Set(s);
      if (copia.has(id)) copia.delete(id);
      else copia.add(id);
      return copia;
    });
    if (!yaEstaba) {
      this.cargarNotas(id);
    }
  }

  estaExpandido(id: string): boolean {
    return this.expandidos().has(id);
  }

  clienteProveedorIdDeLinea(i: number): string | null {
    const l = this.valores().lineas[i];
    if (!l) return null;
    return l.clienteId ?? l.proveedorId ?? null;
  }

  clienteProveedorIdEditar(i: number): string | null {
    const l = this.formEditar().lineas[i];
    if (!l) return null;
    return l.clienteId ?? l.proveedorId ?? null;
  }

  clienteProveedorIdReemplazo(i: number): string | null {
    const l = this.formReemplazo().lineas[i];
    if (!l) return null;
    return l.clienteId ?? l.proveedorId ?? null;
  }

  onTerceroChangeCrear(i: number, sel: TerceroSeleccion | null): void {
    const control = this.lineas.at(i) as LineaForm | null;
    if (!control) return;
    if (!sel) {
      control.patchValue({ clienteId: '', proveedorId: '' });
    } else if (sel.tipo === 'CLIENTE') {
      control.patchValue({ clienteId: sel.id, proveedorId: '' });
    } else {
      control.patchValue({ clienteId: '', proveedorId: sel.id });
    }
    this.recalcular();
  }

  onTerceroChangeEditar(i: number, sel: TerceroSeleccion | null): void {
    if (!sel) {
      this.actualizarLineaEditar(i, { clienteId: '', proveedorId: '' });
    } else if (sel.tipo === 'CLIENTE') {
      this.actualizarLineaEditar(i, { clienteId: sel.id, proveedorId: '' });
    } else {
      this.actualizarLineaEditar(i, { clienteId: '', proveedorId: sel.id });
    }
  }

  onTerceroChangeReemplazo(i: number, sel: TerceroSeleccion | null): void {
    if (!sel) {
      this.actualizarLineaReemplazo(i, { clienteId: '', proveedorId: '' });
    } else if (sel.tipo === 'CLIENTE') {
      this.actualizarLineaReemplazo(i, { clienteId: sel.id, proveedorId: '' });
    } else {
      this.actualizarLineaReemplazo(i, { clienteId: '', proveedorId: sel.id });
    }
  }

  notasDeAsiento(asientoId: string): AuditorNota[] {
    return this.notasPorAsiento().get(asientoId) ?? [];
  }

  notasEstanCargando(asientoId: string): boolean {
    return this.notasCargando().has(asientoId);
  }

  private cargarNotas(asientoId: string): void {
    if (this.notasPorAsiento().has(asientoId)) return;

    this.notasCargando.update((s) => {
      const copia = new Set(s);
      copia.add(asientoId);
      return copia;
    });

    this.api.listarNotas(asientoId).subscribe({
      next: (notas) => {
        this.notasPorAsiento.update((m) => {
          const nuevo = new Map(m);
          nuevo.set(asientoId, notas);
          return nuevo;
        });
        this.notasCargando.update((s) => {
          const copia = new Set(s);
          copia.delete(asientoId);
          return copia;
        });
      },
      error: (err: HttpErrorResponse) => {
        this.notasCargando.update((s) => {
          const copia = new Set(s);
          copia.delete(asientoId);
          return copia;
        });
        this.errorNotas.set(
          this.mensajeDeError(err, 'No se pudieron cargar las notas del asiento'),
        );
      },
    });
  }

  textoNota(asientoId: string): string {
    return this.notaTexto().get(asientoId) ?? '';
  }

  onNotaInput(asientoId: string, event: Event): void {
    const v = (event.target as HTMLTextAreaElement).value;
    this.notaTexto.update((m) => {
      const copia = new Map(m);
      copia.set(asientoId, v);
      return copia;
    });
  }

  puedeGuardarNota(asientoId: string): boolean {
    const t = this.textoNota(asientoId).trim();
    if (t.length === 0) return false;
    if (t.length > MAX_NOTA_CHARS) return false;
    if (this.guardandoNota() !== null) return false;
    return true;
  }

  agregarNota(asientoId: string): void {
    const contenido = this.textoNota(asientoId).trim();
    if (!contenido) return;
    if (contenido.length > MAX_NOTA_CHARS) return;
    if (this.guardandoNota() !== null) return;

    this.errorNotas.set(null);
    this.guardandoNota.set(asientoId);

    this.api.crearNota(asientoId, contenido).subscribe({
      next: (nota) => {
        this.notasPorAsiento.update((m) => {
          const copia = new Map(m);
          const actuales = copia.get(asientoId) ?? [];
          copia.set(asientoId, [...actuales, nota]);
          return copia;
        });
        this.asientos.update((lista) =>
          lista.map((a) =>
            a.id === asientoId ? { ...a, totalNotas: a.totalNotas + 1 } : a,
          ),
        );
        this.notaTexto.update((m) => {
          const copia = new Map(m);
          copia.delete(asientoId);
          return copia;
        });
        this.guardandoNota.set(null);
      },
      error: (err: HttpErrorResponse) => {
        this.guardandoNota.set(null);
        this.errorNotas.set(
          this.mensajeDeError(err, 'No se pudo guardar la nota'),
        );
      },
    });
  }

  toggleRevisado(a: Asiento): void {
    if (!this.puedeEscribirNotas()) return;
    if (this.marcardoRevisado() !== null) return;

    this.errorNotas.set(null);
    this.marcardoRevisado.set(a.id);

    const obs$ = a.revisado
      ? this.api.desmarcarRevisado(a.id)
      : this.api.marcarRevisado(a.id);

    obs$.subscribe({
      next: (actualizado) => {
        this.asientos.update((lista) =>
          lista.map((x) => (x.id === a.id ? actualizado : x)),
        );
        this.marcardoRevisado.set(null);
      },
      error: (err: HttpErrorResponse) => {
        this.marcardoRevisado.set(null);
        this.errorNotas.set(
          this.mensajeDeError(err, 'No se pudo cambiar el estado de revisión'),
        );
      },
    });
  }

  puedeConfirmar(a: Asiento): boolean {
    return this.puedeConfirmarEliminar() && a.estado === 'BORRADOR';
  }

  confirmarAsiento(a: Asiento): void {
    if (!this.puedeConfirmar(a)) return;
    if (this.confirmandoId() !== null) return;

    this.errorCarga.set(null);
    this.exito.set(null);
    this.confirmandoId.set(a.id);

    this.api.confirmar(a.id).subscribe({
      next: () => {
        this.confirmandoId.set(null);
        this.exito.set(`Asiento #${a.numero} confirmado.`);
        this.cargarAsientos();
      },
      error: (err: HttpErrorResponse) => {
        this.confirmandoId.set(null);
        this.errorCarga.set(this.mensajeDeError(err, 'No se pudo confirmar el asiento'));
      },
    });
  }

  puedeEditar(a: Asiento): boolean {
    return this.puedeConfirmarEliminar() && a.estado === 'BORRADOR';
  }

  abrirModalEditar(a: Asiento): void {
    if (!this.puedeEditar(a)) return;

    const lineas: LineaValores[] = (a.asientoDetalles ?? []).map((d) => {
      const debe = Number(d.debe) || 0;
      const haber = Number(d.haber) || 0;
      return {
        cuentaId: d.cuentaId,
        debeCentavos: aCentavos(debe),
        haberCentavos: aCentavos(haber),
        debe,
        haber,
        detalle: d.detalle ?? '',
        clienteId: d.clienteId ?? undefined,
        proveedorId: d.proveedorId ?? undefined,
      };
    });

    this.asientoAEditar.set(a);
    this.formEditar.set({
      fecha: a.fecha.split('T')[0] ?? '',
      glosa: a.glosa,
      tipoOperacion: a.tipoOperacion ?? '',
      lineas: lineas.length >= 2 ? lineas : [...lineas, this.lineaEditarVacia()],
    });
    this.errorEditar.set(null);
  }

  cerrarModalEditar(): void {
    if (this.guardandoEditar()) return;
    this.asientoAEditar.set(null);
    this.errorEditar.set(null);
  }

  actualizarFormEditar(parcial: Partial<{ fecha: string; glosa: string; tipoOperacion: '' | TipoOperacion }>): void {
    this.formEditar.update((f) => ({ ...f, ...parcial }));
  }

  actualizarLineaEditar(
    i: number,
    parcial: Partial<{
      cuentaId: string;
      debe: number;
      haber: number;
      detalle: string;
      clienteId: string;
      proveedorId: string;
    }>,
  ): void {
    this.formEditar.update((f) => {
      const copia = [...f.lineas];
      const actual = copia[i];
      if (!actual) return f;
      const actualizada: LineaValores = { ...actual, ...parcial };
      actualizada.debeCentavos = aCentavos(actualizada.debe);
      actualizada.haberCentavos = aCentavos(actualizada.haber);
      if (!actualizada.clienteId) actualizada.clienteId = undefined;
      if (!actualizada.proveedorId) actualizada.proveedorId = undefined;
      copia[i] = actualizada;
      return { ...f, lineas: copia };
    });
  }

  agregarLineaEditar(): void {
    this.formEditar.update((f) => ({
      ...f,
      lineas: [...f.lineas, this.lineaEditarVacia()],
    }));
  }

  quitarLineaEditar(i: number): void {
    this.formEditar.update((f) => {
      if (f.lineas.length <= 2) return f;
      const copia = [...f.lineas];
      copia.splice(i, 1);
      return { ...f, lineas: copia };
    });
  }

  private lineaEditarVacia(): LineaValores {
    return {
      cuentaId: '',
      debeCentavos: 0,
      haberCentavos: 0,
      debe: 0,
      haber: 0,
      detalle: '',
      clienteId: undefined,
      proveedorId: undefined,
    };
  }

  guardarEditar(): void {
    const a = this.asientoAEditar();
    if (!a) return;
    if (!this.puedeGuardarEditar()) return;

    const f = this.formEditar();
    const detalles: LineaNueva[] = f.lineas.map((l) => {
      const debe = Number(l.debe) || 0;
      const haber = Number(l.haber) || 0;
      return {
        cuentaId: l.cuentaId,
        debe,
        haber,
        ...(l.detalle.trim() && { detalle: l.detalle.trim() }),
        ...(l.clienteId && { clienteId: l.clienteId }),
        ...(l.proveedorId && { proveedorId: l.proveedorId }),
      };
    });

    this.guardandoEditar.set(true);
    this.errorEditar.set(null);

    this.api
      .editar(a.id, {
        fecha: f.fecha,
        glosa: f.glosa.trim(),
        tipoOperacion: f.tipoOperacion || null,
        detalles,
      })
      .subscribe({
        next: (actualizado) => {
          this.guardandoEditar.set(false);
          this.asientoAEditar.set(null);
          this.exito.set(`Asiento #${actualizado.numero} actualizado.`);
          this.cargarAsientos();
        },
        error: (err: HttpErrorResponse) => {
          this.guardandoEditar.set(false);
          this.errorEditar.set(this.mensajeDeError(err, 'No se pudo editar el asiento'));
        },
      });
  }

  puedeEliminar(a: Asiento): boolean {
    return this.puedeConfirmarEliminar() && a.estado === 'BORRADOR';
  }

  abrirModalEliminar(a: Asiento): void {
    if (!this.puedeEliminar(a)) return;
    this.asientoAEliminar.set(a);
    this.errorEliminar.set(null);
  }

  cerrarModalEliminar(): void {
    if (this.eliminandoId() !== null) return;
    this.asientoAEliminar.set(null);
    this.errorEliminar.set(null);
  }

  ejecutarEliminar(): void {
    const a = this.asientoAEliminar();
    if (!a) return;
    if (this.eliminandoId() !== null) return;

    this.errorEliminar.set(null);
    this.eliminandoId.set(a.id);

    this.api.eliminar(a.id).subscribe({
      next: (res) => {
        this.eliminandoId.set(null);
        this.asientoAEliminar.set(null);
        this.exito.set(res.mensaje);
        this.cargarAsientos();
      },
      error: (err: HttpErrorResponse) => {
        this.eliminandoId.set(null);
        this.errorEliminar.set(this.mensajeDeError(err, 'No se pudo eliminar el asiento'));
      },
    });
  }

  puedeAnular(a: Asiento): boolean {
    if (!this.puedeReemplazar()) return false;
    if (a.estado !== 'CONFIRMADO') return false;
    if (a.origen === 'CIERRE') return false;
    if (a.origen === 'REVERSION') return false;
    if (a.asientoReversionId) return false;
    return true;
  }

  esReversion(a: Asiento): boolean {
    return a.origen === 'REVERSION';
  }

  abrirModalAnular(a: Asiento): void {
    this.modalAcciones.set({ tipo: 'anular', asiento: a });
    this.motivoAnulacion.set('');
    this.errorModal.set(null);
  }

  abrirModalReemplazar(a: Asiento): void {
    this.modalAcciones.set({ tipo: 'reemplazar', asiento: a });
    this.motivoAnulacion.set('');
    this.errorModal.set(null);

    const lineas: LineaValores[] = (a.asientoDetalles ?? []).map((d) => {
      const debe = Number(d.debe) || 0;
      const haber = Number(d.haber) || 0;
      return {
        cuentaId: d.cuentaId,
        debeCentavos: aCentavos(debe),
        haberCentavos: aCentavos(haber),
        debe,
        haber,
        detalle: d.detalle ?? '',
        clienteId: d.clienteId ?? undefined,
        proveedorId: d.proveedorId ?? undefined,
      };
    });

    this.formReemplazo.set({
      fecha: a.fecha.split('T')[0] ?? '',
      glosa: a.glosa,
      lineas: lineas.length >= 2 ? lineas : [...lineas, this.lineaReemplazoVacia()],
    });
  }

  cerrarModal(): void {
    this.modalAcciones.set({ tipo: 'ninguno' });
    this.motivoAnulacion.set('');
    this.errorModal.set(null);
  }

  actualizarFormReemplazo(parcial: Partial<{ fecha: string; glosa: string }>): void {
    this.formReemplazo.update((f) => ({ ...f, ...parcial }));
  }

  actualizarLineaReemplazo(
    i: number,
    parcial: Partial<{
      cuentaId: string;
      debe: number;
      haber: number;
      detalle: string;
      clienteId: string;
      proveedorId: string;
    }>,
  ): void {
    this.formReemplazo.update((f) => {
      const copia = [...f.lineas];
      const actual = copia[i];
      if (!actual) return f;
      const actualizada: LineaValores = { ...actual, ...parcial };
      actualizada.debeCentavos = aCentavos(actualizada.debe);
      actualizada.haberCentavos = aCentavos(actualizada.haber);
      if (!actualizada.clienteId) actualizada.clienteId = undefined;
      if (!actualizada.proveedorId) actualizada.proveedorId = undefined;
      copia[i] = actualizada;
      return { ...f, lineas: copia };
    });
  }

  agregarLineaReemplazo(): void {
    this.formReemplazo.update((f) => ({
      ...f,
      lineas: [...f.lineas, this.lineaReemplazoVacia()],
    }));
  }

  quitarLineaReemplazo(i: number): void {
    this.formReemplazo.update((f) => {
      if (f.lineas.length <= 2) return f;
      const copia = [...f.lineas];
      copia.splice(i, 1);
      return { ...f, lineas: copia };
    });
  }

  private lineaReemplazoVacia(): LineaValores {
    return {
      cuentaId: '',
      debeCentavos: 0,
      haberCentavos: 0,
      debe: 0,
      haber: 0,
      detalle: '',
      clienteId: undefined,
      proveedorId: undefined,
    };
  }

  confirmarAccion(): void {
    const m = this.modalAcciones();
    if (m.tipo === 'ninguno') return;
    if (!this.puedeConfirmarModal()) return;

    this.guardandoModal.set(true);
    this.errorModal.set(null);

    const motivo = this.motivoAnulacion().trim();
    const asiento = m.asiento;

    let nuevoAsiento: NuevoAsientoReemplazo | undefined;

    if (m.tipo === 'reemplazar') {
      const f = this.formReemplazo();
      const detalles: LineaNueva[] = f.lineas.map((l) => {
        const debe = Number(l.debe) || 0;
        const haber = Number(l.haber) || 0;
        return {
          cuentaId: l.cuentaId,
          debe,
          haber,
          ...(l.detalle.trim() && { detalle: l.detalle.trim() }),
          ...(l.clienteId && { clienteId: l.clienteId }),
          ...(l.proveedorId && { proveedorId: l.proveedorId }),
        };
      });

      nuevoAsiento = {
        fecha: f.fecha,
        glosa: f.glosa.trim(),
        origen: asiento.origen,
        detalles,
      };
    }

    this.api
      .reemplazar(asiento.id, {
        motivo,
        ...(nuevoAsiento && { nuevoAsiento }),
      })
      .subscribe({
        next: (res) => {
          this.guardandoModal.set(false);
          this.cerrarModal();
          this.exito.set(res.mensaje);
          this.cargarAsientos();
        },
        error: (err: HttpErrorResponse) => {
          this.guardandoModal.set(false);
          this.errorModal.set(this.mensajeDeError(err, 'No se pudo procesar la operación'));
        },
      });
  }

  exportarExcel(): void {
    this.exportar('xlsx');
  }

  exportarPdf(): void {
    this.exportar('pdf');
  }

  private exportar(formato: 'xlsx' | 'pdf'): void {
    this.exportando.set(true);
    this.errorForm.set(null);
    this.api
      .descargarLibroDiario(formato, {
        fechaDesde: this.fechaDesde(),
        fechaHasta: this.fechaHasta(),
        // El documento usa el mismo criterio que la pantalla: sin «histórico» no incluye anulados ni reversiones.
        incluirHistorico: this.mostrarHistorico(),
      })
      .subscribe({
        next: () => this.exportando.set(false),
        error: (err: HttpErrorResponse) => {
          this.exportando.set(false);
          this.errorForm.set(this.mensajeDeError(err, 'No se pudo exportar el libro diario'));
        },
      });
  }

  private readonly locale = inject(LOCALE_ID);

  monto(v: unknown): string {
    return formatNumber(Number(v) || 0, this.locale, '1.2-2');
  }

  /** Helper de template: true si el valor numérico es > 0. */
  montoPositivo(v: unknown): boolean {
    return (Number(v) || 0) > 0;
  }

  fechaCorta(iso: string): string {
    return formatearFechaCalendario(iso);
  }

  fechaHora(iso: string): string {
    if (!iso) return '';
    const fecha = this.fechaCorta(iso);
    const d = new Date(iso);
    if (isNaN(d.getTime())) return fecha;
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${fecha} ${hh}:${mm}`;
  }

  nombreCuenta(d: { cuentaId: string; cuenta?: { codigo: string; nombre: string } }): string {
    if (d.cuenta) return d.cuenta.codigo + ' - ' + d.cuenta.nombre;
    const c = this.cuentasPorId().get(d.cuentaId);
    return c ? c.codigo + ' - ' + c.nombre : d.cuentaId;
  }

  private mensajeDeError(err: HttpErrorResponse, porDefecto: string): string {
    if (err.status === 0) return 'Sin conexion con el servidor';
    if (err.status === 403) return 'Tu rol no tiene permiso para esta operación';
    const msg = err.error?.message;
    return Array.isArray(msg) ? msg.join(', ') : (msg ?? porDefecto);
  }

  /** Al hacer focus en un input de monto, selecciona todo el contenido. */
  seleccionarTodo(event: Event): void {
    (event.target as HTMLInputElement).select();
  }
}
