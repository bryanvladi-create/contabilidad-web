import { FilaGrafico, GraficoFinancieroComponent } from '../../shared/visualizacion/grafico-financiero.component';
import { EsqueletoComponent } from '../../shared/esqueleto.component';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
  WritableSignal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subscription, finalize } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import {
  BalanceGeneral,
  EstadoResultados,
  LibroAuxiliar,
  ReportesService,
  SaldoTerceros,
  TipoReporteTercero,
} from './reportes.service';

type Tab = 'balance' | 'inicial' | 'resultados' | 'terceros';

interface ModalAuxiliar {
  tipo: TipoReporteTercero;
  terceroId: string;
  razonSocial: string;
  identificacion: string;
}

function hoyISO(): string {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
}

function primerDiaDelAnioISO(): string {
  return `${new Date().getFullYear()}-01-01`;
}

@Component({
  selector: 'app-reportes',
  imports: [GraficoFinancieroComponent, EsqueletoComponent, FormsModule, DecimalPipe],
  templateUrl: './reportes.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportesComponent {
  private readonly api = inject(ReportesService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly consultas = new Map<Tab | 'auxiliar', Subscription>();

  readonly tab = signal<Tab>('balance');

  readonly comparar = signal(false);
  readonly muestraBalance = computed(() => this.tab() === 'balance' || this.tab() === 'inicial');

  readonly hastaBalance = signal(hoyISO());
  readonly anioInicial = signal<number | null>(null);
  readonly balance = signal<BalanceGeneral | null>(null);
  readonly cargandoBalance = signal(false);
  readonly errorBalance = signal<string | null>(null);
  readonly exportandoBalance = signal(false);

  readonly desdeResultados = signal(primerDiaDelAnioISO());
  readonly hastaResultados = signal(hoyISO());
  readonly resultados = signal<EstadoResultados | null>(null);
  readonly cargandoResultados = signal(false);
  readonly errorResultados = signal<string | null>(null);
  readonly exportandoResultados = signal(false);

  // ===========================================================================
  // F6 Etapa 2 — Saldo por tercero
  // ===========================================================================

  readonly tipoTercero = signal<TipoReporteTercero>('CXC');
  readonly hastaTerceros = signal(hoyISO());
  readonly saldosTerceros = signal<SaldoTerceros | null>(null);
  readonly cargandoTerceros = signal(false);
  readonly errorTerceros = signal<string | null>(null);
  readonly exportandoTerceros = signal(false);

  // ===========================================================================
  // F6 Etapa 2 — Libro Auxiliar (modal)
  // ===========================================================================

  readonly modalAuxiliar = signal<ModalAuxiliar | null>(null);
  readonly desdeAuxiliar = signal(primerDiaDelAnioISO());
  readonly hastaAuxiliar = signal(hoyISO());
  readonly libroAuxiliar = signal<LibroAuxiliar | null>(null);
  readonly cargandoAuxiliar = signal(false);
  readonly errorAuxiliar = signal<string | null>(null);
  readonly exportandoAuxiliar = signal(false);

  readonly categoriasActivo = computed(() => this.categoriasBalance('activo'));
  readonly categoriasPasivo = computed(() => this.categoriasBalance('pasivo'));
  readonly estructuraBalance = computed<FilaGrafico[]>(() => {
    const b = this.balance();
    if (!b || !(b.activo.categorias.length || b.pasivo.categorias.length || b.patrimonio.lineas.length)) return [];
    return [
      { etiqueta: 'Activos', valores: [b.activo.total, ...(b.comparativo ? [b.comparativo.activo.total] : [])] },
      { etiqueta: 'Pasivos', valores: [b.pasivo.total, ...(b.comparativo ? [b.comparativo.pasivo.total] : [])] },
      { etiqueta: 'Patrimonio', valores: [b.patrimonio.total, ...(b.comparativo ? [b.comparativo.patrimonio.total] : [])] },
    ];
  });
  readonly resultadoPendiente = computed(() => this.balance()?.patrimonio.lineas.find(l => l.cuentaId === '__resultado_ejercicio__'));
  readonly partidasContabilizadas = computed(() => {
    const resultado = this.resultados();
    const anteriores = new Map(resultado?.comparativo?.partidasResultado?.map(p => [p.clave, p]));
    return (resultado?.partidasResultado ?? []).flatMap(partida => {
      const anterior = anteriores.get(partida.clave);
      if (!partida.lineas.length && !anterior?.lineas.length) return [];
      const cuentas = new Map(partida.lineas.map(l => [l.codigo, { ...l, saldoAnterior: 0 }]));
      for (const l of anterior?.lineas ?? []) {
        const actual = cuentas.get(l.codigo) ?? { ...l, saldo: 0, saldoAnterior: 0 };
        cuentas.set(l.codigo, { ...actual, saldoAnterior: l.saldo });
      }
      return [{ ...partida, totalAnterior: anterior?.total ?? 0, cuentas: [...cuentas.values()] }];
    });
  });
  readonly cascadaResultados = computed<FilaGrafico[]>(() => {
    const r = this.resultados();
    const partidas = r?.partidasResultado?.filter(p => p.lineas.length) ?? [];
    if (!r || !(r.ingresos.categorias.length || r.gastos.categorias.length || r.costoVenta?.categorias.length || partidas.length)) return [];
    const filas: FilaGrafico[] = [{ etiqueta: 'Ingresos', valores: [r.ingresos.total] }];
    if (r.costoVenta && r.utilidadBruta != null) {
      filas.push({ etiqueta: 'Costo de ventas', valores: [-r.costoVenta.total], tramo: [r.ingresos.total, r.utilidadBruta] });
      filas.push({ etiqueta: 'Utilidad bruta', valores: [r.utilidadBruta] });
    }
    filas.push({ etiqueta: 'Gastos', valores: [-r.gastos.total], tramo: [r.utilidadBruta ?? r.ingresos.total, r.utilidadOperacional] });
    let subtotal = r.utilidadOperacional;
    for (const partida of partidas) {
      const siguiente = subtotal - partida.total;
      filas.push({ etiqueta: partida.etiqueta, valores: [-partida.total], tramo: [subtotal, siguiente] });
      subtotal = siguiente;
    }
    filas.push({ etiqueta: 'Resultado neto', valores: [r.utilidadNeta] });
    return filas;
  });
  readonly mayoresSaldos = computed<FilaGrafico[]>(() =>
    (this.saldosTerceros()?.terceros ?? [])
      .filter((fila) => fila.saldo > 0)
      .slice(0, 5)
      .map((fila) => ({ id: fila.terceroId, etiqueta: fila.razonSocial, valores: [fila.saldo] })),
  );

  private categoriasBalance(tipo: 'activo' | 'pasivo'): FilaGrafico[] {
    const balance = this.balance();
    if (!balance) return [];
    const actuales = new Map(balance[tipo].categorias.map((fila) => [fila.codigo, fila]));
    const anteriores = new Map((balance.comparativo?.[tipo].categorias ?? []).map((fila) => [fila.codigo, fila]));
    return [...new Set([...actuales.keys(), ...anteriores.keys()])].sort().map((codigo) => ({
      etiqueta: (actuales.get(codigo) ?? anteriores.get(codigo))!.etiqueta,
      valores: [actuales.get(codigo)?.subtotal ?? 0, ...(balance.comparativo ? [anteriores.get(codigo)?.subtotal ?? 0] : [])],
    }));
  }

  abrirAuxiliarDesdeGrafico(id: string): void {
    const tercero = this.saldosTerceros()?.terceros.find((fila) => fila.terceroId === id);
    if (tercero) this.abrirModalAuxiliar(tercero);
  }

  constructor() {
    this.cargarBalance();
    this.cargarResultados();
    this.cargarTerceros();

    this.auth.empresaCambiando$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.anioInicial.set(null);
      this.balance.set(null);
      this.resultados.set(null);
      this.saldosTerceros.set(null);
      this.cerrarModalAuxiliar();
      this.cargarBalance();
      this.cargarResultados();
      this.cargarTerceros();
    });
  }

  cambiarTab(t: Tab): void {
    const anterior = this.tab();
    this.tab.set(t);
    if (t !== anterior && this.muestraBalance()) this.cargarBalance();
  }

  toggleComparar(): void {
    this.comparar.update((v) => !v);
    this.cargarBalance();
    this.cargarResultados();
  }

  claseTab(t: Tab): string {
    const base = 'px-4 py-2 text-sm font-medium -mb-px border-b-2 transition-colors';
    return this.tab() === t
      ? `${base} border-slate-900 text-slate-900`
      : `${base} border-transparent text-slate-500 hover:text-slate-700`;
  }

  // ===========================================================================
  // Balance
  // ===========================================================================

  cargarBalance(): void {
    this.consultar(
      'balance', this.tab() === 'inicial' ? this.api.estadoInicial(this.anioInicial()) : this.api.balanceGeneral(this.hastaBalance(), this.comparar()),
      this.balance, this.cargandoBalance, this.errorBalance, 'No se pudo cargar el balance',
    );
  }

  verResultadosAlCorte(corte: string): void {
    this.desdeResultados.set(`${corte.slice(0, 4)}-01-01`);
    this.hastaResultados.set(corte);
    this.cambiarTab('resultados');
    this.cargarResultados();
  }

  // ===========================================================================
  // Estado de Resultados
  // ===========================================================================

  cargarResultados(): void {
    this.consultar(
      'resultados', this.api.estadoResultados(this.desdeResultados(), this.hastaResultados(), this.comparar()),
      this.resultados, this.cargandoResultados, this.errorResultados, 'No se pudo cargar el estado de resultados',
    );
  }

  // ===========================================================================
  // F6 Etapa 2 — Saldo por tercero
  // ===========================================================================

  onTipoTerceroChange(tipo: TipoReporteTercero): void {
    this.tipoTercero.set(tipo);
    this.cargarTerceros();
  }

  cargarTerceros(): void {
    this.consultar(
      'terceros', this.api.saldoTerceros(this.tipoTercero(), this.hastaTerceros()),
      this.saldosTerceros, this.cargandoTerceros, this.errorTerceros, 'No se pudo cargar el saldo por tercero',
    );
  }

  exportarTercerosPdf(): void {
    const r = this.saldosTerceros();
    if (!r || this.exportandoTerceros()) return;
    this.exportar(
      this.api.descargarSaldoTercerosPdf(r.tipo, r.hasta.slice(0, 10)),
      this.exportandoTerceros, this.errorTerceros, 'No se pudo exportar el PDF',
    );
  }

  exportarTercerosExcel(): void {
    const r = this.saldosTerceros();
    if (!r || this.exportandoTerceros()) return;
    this.exportar(
      this.api.descargarSaldoTercerosExcel(r.tipo, r.hasta.slice(0, 10)),
      this.exportandoTerceros, this.errorTerceros, 'No se pudo exportar el Excel',
    );
  }

  // ===========================================================================
  // F6 Etapa 2 — Libro Auxiliar (modal)
  // ===========================================================================

  abrirModalAuxiliar(t: {
    terceroId: string;
    razonSocial: string;
    identificacion: string;
  }): void {
    this.modalAuxiliar.set({
      tipo: this.saldosTerceros()?.tipo ?? this.tipoTercero(),
      terceroId: t.terceroId,
      razonSocial: t.razonSocial,
      identificacion: t.identificacion,
    });
    this.libroAuxiliar.set(null);
    this.errorAuxiliar.set(null);
    this.cargarAuxiliar();
  }

  cerrarModalAuxiliar(): void {
    this.consultas.get('auxiliar')?.unsubscribe();
    this.cargandoAuxiliar.set(false);
    this.modalAuxiliar.set(null);
    this.libroAuxiliar.set(null);
    this.errorAuxiliar.set(null);
  }

  cargarAuxiliar(): void {
    const modal = this.modalAuxiliar();
    if (!modal) return;
    this.consultar(
      'auxiliar', this.api.libroAuxiliar(modal.tipo, modal.terceroId, this.desdeAuxiliar(), this.hastaAuxiliar()),
      this.libroAuxiliar, this.cargandoAuxiliar, this.errorAuxiliar, 'No se pudo cargar el libro auxiliar',
    );
  }

  exportarAuxiliarPdf(): void {
    const r = this.libroAuxiliar();
    if (!r || this.exportandoAuxiliar()) return;
    this.exportar(
      this.api.descargarLibroAuxiliarPdf(r.tipo, r.tercero.id, r.desde.slice(0, 10), r.hasta.slice(0, 10)),
      this.exportandoAuxiliar, this.errorAuxiliar, 'No se pudo exportar el PDF',
    );
  }

  exportarAuxiliarExcel(): void {
    const r = this.libroAuxiliar();
    if (!r || this.exportandoAuxiliar()) return;
    this.exportar(
      this.api.descargarLibroAuxiliarExcel(r.tipo, r.tercero.id, r.desde.slice(0, 10), r.hasta.slice(0, 10)),
      this.exportandoAuxiliar, this.errorAuxiliar, 'No se pudo exportar el Excel',
    );
  }

  // ===========================================================================
  // Helpers para el template (comparativos)
  // ===========================================================================

  catAnterior(
    categorias: { codigo: string; subtotal: number }[],
    codigo: string,
  ): { codigo: string; subtotal: number } | undefined {
    return categorias.find((c) => c.codigo === codigo);
  }

  lineaAnterior(
    bloque: { activo?: unknown; pasivo?: unknown; ingresos?: unknown; gastos?: unknown },
    codigoCat: string,
    codigoLinea: string,
    seccion: 'activo' | 'pasivo' | 'ingresos' | 'gastos',
  ): number | undefined {
    const sec = bloque[seccion] as
      | { categorias: { codigo: string; lineas: { codigo: string; saldo: number }[] }[] }
      | undefined;
    const cat = sec?.categorias?.find((c) => c.codigo === codigoCat);
    return cat?.lineas?.find((l) => l.codigo === codigoLinea)?.saldo;
  }

  // ===========================================================================
  // Exportación — reportes existentes
  // ===========================================================================

  exportarBalancePdf(): void {
    const r = this.balance();
    if (!r || this.exportandoBalance()) return;
    this.exportar(
      this.tab() === 'inicial' ? this.api.descargarEstadoInicial('pdf', Number(r.corteAl.slice(0, 4))) : this.api.descargarBalanceGeneralPdf(r.corteAl.slice(0, 10), Boolean(r.comparativo)),
      this.exportandoBalance, this.errorBalance, 'No se pudo exportar el PDF',
    );
  }

  exportarBalanceExcel(): void {
    const r = this.balance();
    if (!r || this.exportandoBalance()) return;
    this.exportar(
      this.tab() === 'inicial' ? this.api.descargarEstadoInicial('xlsx', Number(r.corteAl.slice(0, 4))) : this.api.descargarBalanceGeneralExcel(r.corteAl.slice(0, 10), Boolean(r.comparativo)),
      this.exportandoBalance, this.errorBalance, 'No se pudo exportar el Excel',
    );
  }

  exportarResultadosPdf(): void {
    const r = this.resultados();
    if (!r || this.exportandoResultados()) return;
    this.exportar(
      this.api.descargarEstadoResultadosPdf(r.desde.slice(0, 10), r.hasta.slice(0, 10), Boolean(r.comparativo)),
      this.exportandoResultados, this.errorResultados, 'No se pudo exportar el PDF',
    );
  }

  exportarResultadosExcel(): void {
    const r = this.resultados();
    if (!r || this.exportandoResultados()) return;
    this.exportar(
      this.api.descargarEstadoResultadosExcel(r.desde.slice(0, 10), r.hasta.slice(0, 10), Boolean(r.comparativo)),
      this.exportandoResultados, this.errorResultados, 'No se pudo exportar el Excel',
    );
  }

  private consultar<T>(
    clave: Tab | 'auxiliar',
    peticion: Observable<T>,
    resultado: WritableSignal<T | null>,
    cargando: WritableSignal<boolean>,
    error: WritableSignal<string | null>,
    mensaje: string,
  ): void {
    this.consultas.get(clave)?.unsubscribe();
    resultado.set(null);
    error.set(null);
    cargando.set(true);
    this.consultas.set(clave, peticion.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (datos) => resultado.set(datos),
      error: (err: HttpErrorResponse) => {
        cargando.set(false);
        error.set(this.mensajeDeError(err, mensaje));
      },
      complete: () => cargando.set(false),
    }));
  }

  private exportar(
    peticion: Observable<void>,
    exportando: WritableSignal<boolean>,
    error: WritableSignal<string | null>,
    mensaje: string,
  ): void {
    exportando.set(true);
    error.set(null);
    peticion.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => exportando.set(false)),
    ).subscribe({ error: (err: HttpErrorResponse) => error.set(this.mensajeDeError(err, mensaje)) });
  }

  private mensajeDeError(err: HttpErrorResponse, porDefecto: string): string {
    if (err.status === 0) return 'Sin conexión con el servidor';
    if (err.status === 403) return 'Tu rol no tiene permiso para ver este reporte';
    const msg = err.error?.message;
    return Array.isArray(msg) ? msg.join(', ') : (msg ?? porDefecto);
  }
}
