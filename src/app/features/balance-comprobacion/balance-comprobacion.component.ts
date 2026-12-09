import { RangoRapidoComponent } from '../../shared/rango-rapido.component';
import { EsqueletoComponent } from '../../shared/esqueleto.component';
import { CommonModule, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { puedeEditar } from '../../core/permisos.util';
import { RelojService } from '../../core/reloj.service';
import { ReportesService } from '../reportes/reportes.service';
import {
  BalanceComprobacion,
  BalanceComprobacionService,
  FiltrosBalanceComprobacion,
} from './balance-comprobacion.service';

function hoyISO(): string {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
}

function primerDiaAnioISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-01-01`;
}

@Component({
  selector: 'app-balance-comprobacion',
  standalone: true,
  imports: [RangoRapidoComponent, EsqueletoComponent, CommonModule, FormsModule, DecimalPipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-4">
      <!-- ============================================================
           Header
           ============================================================ -->
      <header class="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 class="text-xl font-semibold text-slate-900">Balance de Comprobación</h1>
          <p class="text-sm text-slate-500">
            Sumas y saldos por cuenta. Verifica que Σ Debe = Σ Haber.
          </p>
        </div>

        @if (reporte()) {
          <div class="flex flex-col gap-2 sm:flex-row">
            <button type="button" (click)="exportar('pdf')" [disabled]="exportando() !== null"
              class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:w-auto">
              {{ exportando() === 'pdf' ? 'Generando...' : 'Exportar PDF' }}
            </button>
            <button type="button" (click)="exportar('xlsx')" [disabled]="exportando() !== null"
              class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:w-auto">
              {{ exportando() === 'xlsx' ? 'Generando...' : 'Exportar Excel' }}
            </button>
          </div>
        }
      </header>

      <!-- ============================================================
           Filtros
           ============================================================ -->
      <div class="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 md:grid-cols-4">
        <h2 class="text-sm font-semibold text-slate-800 sm:col-span-2 md:col-span-4">Filtros de consulta</h2>
        <app-rango-rapido class="sm:col-span-2 md:col-span-4"
          (seleccionado)="desde = $event.desde; hasta = $event.hasta" />
        <label class="text-sm">
          <span class="block text-slate-600">Desde</span>
          <input type="date" [(ngModel)]="desde"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </label>

        <label class="text-sm">
          <span class="block text-slate-600">Hasta</span>
          <input type="date" [(ngModel)]="hasta"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </label>

        <label class="text-sm sm:col-span-2 md:col-span-1">
          <span class="block text-slate-600">Centro de costo (opcional)</span>
          <select [(ngModel)]="centroCosto"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">— Todos —</option>
            @for (c of centrosCosto(); track c) {
              <option [value]="c">{{ c }}</option>
            }
          </select>
        </label>

        <label class="flex items-center gap-2 text-sm text-slate-600 sm:col-span-2 md:col-span-4">
          <input type="checkbox" [(ngModel)]="incluirCierre" />
          Incluir el asiento de cierre anual
          <span class="text-xs text-slate-400">(desmárcalo para ver el balance anterior al cierre)</span>
        </label>

        <div class="flex items-end sm:col-span-2 md:col-span-1">
          <button type="button" (click)="consultar()" [disabled]="cargando() || !desde || !hasta"
            class="w-full rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50">
            {{ cargando() ? 'Consultando...' : 'Consultar' }}
          </button>
        </div>
      </div>

      @if (error()) {
        <div class="rounded-lg bg-red-50 p-3 text-sm text-red-800">
          {{ error() }}
          <button type="button" class="ml-2 underline" (click)="error.set(null)">cerrar</button>
        </div>
      }

      @if (cargando()) {
        <app-esqueleto texto="Consultando el informe…" />
      } @else if (reporte(); as r) {
        <!-- ============================================================
             Encabezado + banner OK/DESCUADRE
             ============================================================ -->
        <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p class="text-xs text-slate-500">
            <strong class="text-slate-700">Filtros aplicados:</strong> Del {{ formatearFecha(r.desde) }} al {{ formatearFecha(r.hasta) }}
            · <span data-testid="criterio-cierre">{{ r.incluyeCierre ? 'Incluye el asiento de cierre anual' : 'Anterior al cierre (sin asiento de cierre)' }}</span>
            · Centro de costo: <strong>{{ r.centroCosto || 'Todos' }}</strong>
          </p>
          @if (filtrosPendientes()) {
            <p role="status" class="mt-2 text-xs text-amber-800">
              Hay cambios en los filtros. Pulsa Consultar para actualizar el informe y sus exportaciones.
            </p>
          }
          @if (r.cuadra) {
            <p class="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">
              ✅ OK: Suma del Debe = Suma del Haber · Saldo deudor = Saldo acreedor
            </p>
          } @else {
            <p class="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
              ⚠️ DESCUADRE: revisá los asientos confirmados en el período.
            </p>
          }
        </div>

        @if (r.cuentas[0]?.ajustes) {
          <details class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <summary class="cursor-pointer text-sm font-semibold text-slate-800">Ver saldo previo y ajustes del rango</summary>
            <p class="mt-2 text-xs text-slate-600">Incluye los asientos confirmados con origen Ajuste contable. El saldo ajustado coincide con el Balance de comprobación de esta consulta.</p>
            @if (puedePrepararAjuste()) {
              <div class="my-3 flex flex-wrap gap-4 text-sm text-sky-800">
                <a routerLink="/libro-diario" [queryParams]="{ prepararAjuste: 1, ajusteFecha: r.hasta }" class="underline">Preparar ajuste en Libro Diario</a>
                <a routerLink="/formulario-104" class="underline">Compensar IVA</a>
              </div>
            }
            <div class="mt-3 overflow-x-auto">
              <table class="w-full min-w-[43rem] text-sm">
                <caption class="sr-only">Desglose de ajustes por cuenta en dólares</caption>
                <thead class="bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th scope="col" class="px-3 py-2 text-left" rowspan="2">Cuenta</th>
                    <th scope="colgroup" colspan="2" class="px-3 py-2 text-center">Saldo previo</th>
                    <th scope="colgroup" colspan="2" class="px-3 py-2 text-center">Ajustes</th>
                    <th scope="colgroup" colspan="2" class="px-3 py-2 text-center">Saldo ajustado</th>
                  </tr>
                  <tr>
                    @for (etiqueta of ['Deudor', 'Acreedor', 'Debe', 'Haber', 'Deudor', 'Acreedor']; track $index) {
                      <th scope="col" class="px-3 py-2 text-right">{{ etiqueta }}</th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (c of r.cuentas; track c.cuentaId) {
                    @if (c.ajustes; as a) {
                      <tr class="border-t border-slate-100">
                        <th scope="row" class="px-3 py-2 text-left font-medium">
                          {{ c.codigo }} · {{ c.nombre }}
                          @if (puedePrepararAjuste()) {
                            <a routerLink="/libro-diario" [queryParams]="{ prepararAjuste: 1, ajusteCuenta: c.cuentaId, ajusteFecha: r.hasta }"
                              [attr.aria-label]="'Preparar ajuste para ' + c.nombre" class="ml-2 text-xs text-sky-800 underline">Ajustar</a>
                          }
                        </th>
                        @for (monto of [a.deudorPrevio, a.acreedorPrevio, a.debe, a.haber, c.saldoDeudor, c.saldoAcreedor]; track $index) {
                          <td class="px-3 py-2 text-right font-mono">{{ monto | number: '1.2-2' }}</td>
                        }
                      </tr>
                    }
                  }
                </tbody>
              </table>
            </div>
          </details>
        }

        <!-- ============================================================
             Vista desktop: tabla (≥ lg)
             ============================================================ -->
        <div class="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm lg:block">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th class="px-3 py-2">Código</th>
                <th class="px-3 py-2">Cuenta</th>
                <th class="px-3 py-2 text-right">Debe</th>
                <th class="px-3 py-2 text-right">Haber</th>
                <th class="px-3 py-2 text-right">Saldo deudor</th>
                <th class="px-3 py-2 text-right">Saldo acreedor</th>
              </tr>
            </thead>
            <tbody>
              @for (c of r.cuentas; track c.cuentaId) {
                <tr class="border-t border-slate-100 hover:bg-slate-50">
                  <td class="px-3 py-2 font-mono text-xs text-slate-700">{{ c.codigo }}</td>
                  <td class="px-3 py-2 text-slate-700">{{ c.nombre }}</td>
                  <td class="px-3 py-2 text-right font-mono text-slate-700">{{ c.totalDebe | number: '1.2-2' }}</td>
                  <td class="px-3 py-2 text-right font-mono text-slate-700">{{ c.totalHaber | number: '1.2-2' }}</td>
                  <td class="px-3 py-2 text-right font-mono text-slate-700">
                    {{ c.saldoDeudor > 0 ? (c.saldoDeudor | number: '1.2-2') : '—' }}
                  </td>
                  <td class="px-3 py-2 text-right font-mono text-slate-700">
                    {{ c.saldoAcreedor > 0 ? (c.saldoAcreedor | number: '1.2-2') : '—' }}
                  </td>
                </tr>
              }
              @if (r.cuentas.length === 0) {
                <tr class="border-t border-slate-100">
                  <td colspan="6" class="px-3 py-4 text-center text-sm italic text-slate-500">
                    Sin movimientos en el rango seleccionado.
                  </td>
                </tr>
              }
              <tr class="border-t-2 border-slate-800 bg-slate-100">
                <td colspan="2" class="px-3 py-2 text-sm font-semibold text-slate-800">TOTALES</td>
                <td class="px-3 py-2 text-right font-mono font-bold text-slate-900">
                  {{ r.totalDebe | number: '1.2-2' }}
                </td>
                <td class="px-3 py-2 text-right font-mono font-bold text-slate-900">
                  {{ r.totalHaber | number: '1.2-2' }}
                </td>
                <td class="px-3 py-2 text-right font-mono font-bold text-slate-900">
                  {{ r.totalSaldoDeudor | number: '1.2-2' }}
                </td>
                <td class="px-3 py-2 text-right font-mono font-bold text-slate-900">
                  {{ r.totalSaldoAcreedor | number: '1.2-2' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- ============================================================
             Vista móvil/tablet: cards apiladas (< lg)
             ============================================================ -->
        <div class="space-y-2 lg:hidden">
          @for (c of r.cuentas; track c.cuentaId) {
            <div class="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0 flex-1">
                  <p class="font-mono text-xs text-slate-500">{{ c.codigo }}</p>
                  <p class="mt-0.5 text-sm font-medium text-slate-800">{{ c.nombre }}</p>
                </div>
              </div>

              <div class="mt-2 grid grid-cols-2 gap-2 text-xs">
                <div class="flex items-center justify-between rounded-lg bg-slate-50 px-2 py-1">
                  <span class="text-slate-500">Debe</span>
                  <span class="font-mono text-slate-700">{{ c.totalDebe | number: '1.2-2' }}</span>
                </div>
                <div class="flex items-center justify-between rounded-lg bg-slate-50 px-2 py-1">
                  <span class="text-slate-500">Haber</span>
                  <span class="font-mono text-slate-700">{{ c.totalHaber | number: '1.2-2' }}</span>
                </div>
              </div>

              @if (c.saldoDeudor > 0 || c.saldoAcreedor > 0) {
                <div class="mt-2 grid grid-cols-2 gap-2 text-xs">
                  @if (c.saldoDeudor > 0) {
                    <div class="flex items-center justify-between rounded-lg bg-emerald-50 px-2 py-1">
                      <span class="text-emerald-700">Saldo deudor</span>
                      <span class="font-mono font-semibold text-emerald-900">
                        {{ c.saldoDeudor | number: '1.2-2' }}
                      </span>
                    </div>
                  } @else {
                    <div></div>
                  }
                  @if (c.saldoAcreedor > 0) {
                    <div class="flex items-center justify-between rounded-lg bg-sky-50 px-2 py-1">
                      <span class="text-sky-700">Saldo acreedor</span>
                      <span class="font-mono font-semibold text-sky-900">
                        {{ c.saldoAcreedor | number: '1.2-2' }}
                      </span>
                    </div>
                  } @else {
                    <div></div>
                  }
                </div>
              }
            </div>
          }

          @if (r.cuentas.length === 0) {
            <p class="rounded-xl border border-slate-200 bg-white p-5 text-center text-sm italic text-slate-500 shadow-sm">
              Sin movimientos en el rango seleccionado.
            </p>
          }

          <!-- Totales -->
          <div class="rounded-xl border-2 border-slate-800 bg-slate-100 p-3 shadow-sm">
            <p class="text-xs font-semibold uppercase tracking-wide text-slate-800">Totales</p>
            <div class="mt-2 grid grid-cols-2 gap-2 text-sm">
              <div class="flex items-center justify-between">
                <span class="text-slate-600">Debe</span>
                <span class="font-mono font-bold text-slate-900">
                  {{ r.totalDebe | number: '1.2-2' }}
                </span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-slate-600">Haber</span>
                <span class="font-mono font-bold text-slate-900">
                  {{ r.totalHaber | number: '1.2-2' }}
                </span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-slate-600">S. deudor</span>
                <span class="font-mono font-bold text-slate-900">
                  {{ r.totalSaldoDeudor | number: '1.2-2' }}
                </span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-slate-600">S. acreedor</span>
                <span class="font-mono font-bold text-slate-900">
                  {{ r.totalSaldoAcreedor | number: '1.2-2' }}
                </span>
              </div>
            </div>
          </div>
        </div>
      } @else if (!cargando()) {
        <div class="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Elegí un rango de fechas y presioná <strong>Consultar</strong>.
        </div>
      }
    </div>
  `,
})
export class BalanceComprobacionComponent {
  private readonly api = inject(BalanceComprobacionService);
  private readonly reportesApi = inject(ReportesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);

  puedePrepararAjuste(): boolean {
    return puedeEditar(this.auth.usuario(), 'asientos.crear', this.reloj.ahora());
  }

  readonly centrosCosto = signal<string[]>([]);
  readonly reporte = signal<BalanceComprobacion | null>(null);
  readonly cargando = signal(false);
  readonly error = signal<string | null>(null);
  readonly exportando = signal<'pdf' | 'xlsx' | null>(null);

  desde = primerDiaAnioISO();
  hasta = hoyISO();
  centroCosto = '';
  incluirCierre = true;

  constructor() {
    this.cargarCentrosCosto();
  }

  private cargarCentrosCosto(): void {
    this.reportesApi.centrosCosto().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (cs: string[]) => this.centrosCosto.set(cs),
      error: () => this.centrosCosto.set([]),
    });
  }

  filtrosPendientes(): boolean {
    const r = this.reporte();
    return !!r && (r.desde !== this.desde ||
      r.hasta !== this.hasta ||
      (r.centroCosto || '') !== this.centroCosto ||
      r.incluyeCierre !== this.incluirCierre);
  }

  consultar(): void {
    if (!this.desde || !this.hasta) return;
    if (this.cargando()) return;
    this.cargando.set(true);
    this.error.set(null);
    this.reporte.set(null);

    const filtros: FiltrosBalanceComprobacion = {
      desde: this.desde,
      hasta: this.hasta,
      centroCosto: this.centroCosto || null,
      incluirCierre: this.incluirCierre,
    };

    this.api.consultar(filtros).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.reporte.set(r);
        this.cargando.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(this.mensaje(err, 'No se pudo generar el Balance de Comprobación'));
        this.reporte.set(null);
        this.cargando.set(false);
      },
    });
  }

  exportar(formato: 'pdf' | 'xlsx'): void {
    const reporte = this.reporte();
    if (!reporte || this.exportando()) return;
    this.exportando.set(formato);
    this.error.set(null);

    const filtros: FiltrosBalanceComprobacion = {
      desde: reporte.desde.slice(0, 10),
      hasta: reporte.hasta.slice(0, 10),
      centroCosto: reporte.centroCosto,
      incluirCierre: reporte.incluyeCierre,
    };

    const obs$ = formato === 'pdf'
      ? this.api.exportarPdf(filtros)
      : this.api.exportarExcel(filtros);

    obs$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (blob) => {
        const ext = formato === 'pdf' ? 'pdf' : 'xlsx';
        this.api.descargar(blob, `balance-comprobacion-${filtros.desde}_${filtros.hasta}.${ext}`);
        this.exportando.set(null);
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(this.mensaje(err, 'No se pudo exportar el reporte'));
        this.exportando.set(null);
      },
    });
  }

  formatearFecha(iso: string): string {
    if (!iso) return '';
    const [y, m, d] = iso.split('T')[0].split('-');
    return `${d}/${m}/${y}`;
  }

  private mensaje(err: HttpErrorResponse, def: string): string {
    if (err.status === 0) return 'Sin conexión con el servidor';
    const m = err.error?.message;
    return Array.isArray(m) ? m.join(', ') : (m ?? def);
  }
}
