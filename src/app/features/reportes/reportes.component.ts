import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/auth.service';
import {
  BalanceGeneral,
  EstadoResultados,
  LibroAuxiliar,
  ReportesService,
  SaldoTerceros,
  TipoReporteTercero,
} from './reportes.service';

type Tab = 'balance' | 'resultados' | 'terceros';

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
  imports: [FormsModule, DecimalPipe],
  templateUrl: './reportes.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportesComponent {
  private readonly api = inject(ReportesService);
  private readonly auth = inject(AuthService);

  readonly tab = signal<Tab>('balance');

  readonly comparar = signal(false);

  readonly hastaBalance = signal(hoyISO());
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

  constructor() {
    this.cargarBalance();
    this.cargarResultados();
    this.cargarTerceros();

    this.auth.empresaCambiando$.pipe(takeUntilDestroyed()).subscribe(() => {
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
    this.tab.set(t);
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
    this.cargandoBalance.set(true);
    this.errorBalance.set(null);
    this.api.balanceGeneral(this.hastaBalance(), this.comparar()).subscribe({
      next: (data) => {
        this.balance.set(data);
        this.cargandoBalance.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.errorBalance.set(this.mensajeDeError(err, 'No se pudo cargar el balance'));
        this.cargandoBalance.set(false);
      },
    });
  }

  // ===========================================================================
  // Estado de Resultados
  // ===========================================================================

  cargarResultados(): void {
    this.cargandoResultados.set(true);
    this.errorResultados.set(null);
    this.api
      .estadoResultados(this.desdeResultados(), this.hastaResultados(), this.comparar())
      .subscribe({
        next: (data) => {
          this.resultados.set(data);
          this.cargandoResultados.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.errorResultados.set(
            this.mensajeDeError(err, 'No se pudo cargar el estado de resultados'),
          );
          this.cargandoResultados.set(false);
        },
      });
  }

  // ===========================================================================
  // F6 Etapa 2 — Saldo por tercero
  // ===========================================================================

  onTipoTerceroChange(tipo: TipoReporteTercero): void {
    this.tipoTercero.set(tipo);
    this.cargarTerceros();
  }

  cargarTerceros(): void {
    this.cargandoTerceros.set(true);
    this.errorTerceros.set(null);
    this.api.saldoTerceros(this.tipoTercero(), this.hastaTerceros()).subscribe({
      next: (data) => {
        this.saldosTerceros.set(data);
        this.cargandoTerceros.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.errorTerceros.set(
          this.mensajeDeError(err, 'No se pudo cargar el saldo por tercero'),
        );
        this.cargandoTerceros.set(false);
      },
    });
  }

  exportarTercerosPdf(): void {
    this.exportandoTerceros.set(true);
    this.errorTerceros.set(null);
    this.api
      .descargarSaldoTercerosPdf(this.tipoTercero(), this.hastaTerceros())
      .subscribe({
        next: () => this.exportandoTerceros.set(false),
        error: (err) => {
          this.exportandoTerceros.set(false);
          this.errorTerceros.set(this.mensajeDeError(err, 'No se pudo exportar el PDF'));
        },
      });
  }

  exportarTercerosExcel(): void {
    this.exportandoTerceros.set(true);
    this.errorTerceros.set(null);
    this.api
      .descargarSaldoTercerosExcel(this.tipoTercero(), this.hastaTerceros())
      .subscribe({
        next: () => this.exportandoTerceros.set(false),
        error: (err) => {
          this.exportandoTerceros.set(false);
          this.errorTerceros.set(this.mensajeDeError(err, 'No se pudo exportar el Excel'));
        },
      });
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
      tipo: this.tipoTercero(),
      terceroId: t.terceroId,
      razonSocial: t.razonSocial,
      identificacion: t.identificacion,
    });
    this.libroAuxiliar.set(null);
    this.errorAuxiliar.set(null);
    this.cargarAuxiliar();
  }

  cerrarModalAuxiliar(): void {
    this.modalAuxiliar.set(null);
    this.libroAuxiliar.set(null);
    this.errorAuxiliar.set(null);
  }

  cargarAuxiliar(): void {
    const m = this.modalAuxiliar();
    if (!m) return;
    this.cargandoAuxiliar.set(true);
    this.errorAuxiliar.set(null);
    this.api
      .libroAuxiliar(m.tipo, m.terceroId, this.desdeAuxiliar(), this.hastaAuxiliar())
      .subscribe({
        next: (data) => {
          this.libroAuxiliar.set(data);
          this.cargandoAuxiliar.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.errorAuxiliar.set(
            this.mensajeDeError(err, 'No se pudo cargar el libro auxiliar'),
          );
          this.cargandoAuxiliar.set(false);
        },
      });
  }

  exportarAuxiliarPdf(): void {
    const m = this.modalAuxiliar();
    if (!m) return;
    this.exportandoAuxiliar.set(true);
    this.errorAuxiliar.set(null);
    this.api
      .descargarLibroAuxiliarPdf(m.tipo, m.terceroId, this.desdeAuxiliar(), this.hastaAuxiliar())
      .subscribe({
        next: () => this.exportandoAuxiliar.set(false),
        error: (err) => {
          this.exportandoAuxiliar.set(false);
          this.errorAuxiliar.set(this.mensajeDeError(err, 'No se pudo exportar el PDF'));
        },
      });
  }

  exportarAuxiliarExcel(): void {
    const m = this.modalAuxiliar();
    if (!m) return;
    this.exportandoAuxiliar.set(true);
    this.errorAuxiliar.set(null);
    this.api
      .descargarLibroAuxiliarExcel(m.tipo, m.terceroId, this.desdeAuxiliar(), this.hastaAuxiliar())
      .subscribe({
        next: () => this.exportandoAuxiliar.set(false),
        error: (err) => {
          this.exportandoAuxiliar.set(false);
          this.errorAuxiliar.set(this.mensajeDeError(err, 'No se pudo exportar el Excel'));
        },
      });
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
    this.exportandoBalance.set(true);
    this.errorBalance.set(null);
    this.api.descargarBalanceGeneralPdf(this.hastaBalance(), this.comparar()).subscribe({
      next: () => this.exportandoBalance.set(false),
      error: (err) => {
        this.exportandoBalance.set(false);
        this.errorBalance.set(this.mensajeDeError(err, 'No se pudo exportar el PDF'));
      },
    });
  }

  exportarBalanceExcel(): void {
    this.exportandoBalance.set(true);
    this.errorBalance.set(null);
    this.api.descargarBalanceGeneralExcel(this.hastaBalance(), this.comparar()).subscribe({
      next: () => this.exportandoBalance.set(false),
      error: (err) => {
        this.exportandoBalance.set(false);
        this.errorBalance.set(this.mensajeDeError(err, 'No se pudo exportar el Excel'));
      },
    });
  }

  exportarResultadosPdf(): void {
    this.exportandoResultados.set(true);
    this.errorResultados.set(null);
    this.api
      .descargarEstadoResultadosPdf(this.desdeResultados(), this.hastaResultados(), this.comparar())
      .subscribe({
        next: () => this.exportandoResultados.set(false),
        error: (err) => {
          this.exportandoResultados.set(false);
          this.errorResultados.set(this.mensajeDeError(err, 'No se pudo exportar el PDF'));
        },
      });
  }

  exportarResultadosExcel(): void {
    this.exportandoResultados.set(true);
    this.errorResultados.set(null);
    this.api
      .descargarEstadoResultadosExcel(this.desdeResultados(), this.hastaResultados(), this.comparar())
      .subscribe({
        next: () => this.exportandoResultados.set(false),
        error: (err) => {
          this.exportandoResultados.set(false);
          this.errorResultados.set(this.mensajeDeError(err, 'No se pudo exportar el Excel'));
        },
      });
  }

  private mensajeDeError(err: HttpErrorResponse, porDefecto: string): string {
    if (err.status === 0) return 'Sin conexión con el servidor';
    if (err.status === 403) return 'Tu rol no tiene permiso para ver este reporte';
    const msg = err.error?.message;
    return Array.isArray(msg) ? msg.join(', ') : (msg ?? porDefecto);
  }
}