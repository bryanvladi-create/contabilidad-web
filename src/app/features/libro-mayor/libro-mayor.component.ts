import { RangoRapidoComponent, esFechaIso } from '../../shared/rango-rapido.component';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EsqueletoComponent } from '../../shared/esqueleto.component';

import { CommonModule, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { PlanCuenta, PlanCuentasService } from '../plan-cuentas/plan-cuentas.service';
import { ReportesService } from '../reportes/reportes.service';
import { etiquetaSaldoAnterior } from './libro-mayor.util';
import {
  FiltrosLibroMayor,
  LibroMayor,
  LibroMayorService,
} from './libro-mayor.service';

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
  selector: 'app-libro-mayor',
  standalone: true,
  imports: [RangoRapidoComponent, RouterLink, EsqueletoComponent, CommonModule, FormsModule, DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-4">
      <!-- ============================================================
           Header
           ============================================================ -->
      <header class="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 class="text-xl font-semibold text-slate-900">Libro Mayor</h1>
          <p class="text-sm text-slate-500">
            Movimientos y saldo acumulado por cuenta, con filtro por rango de fechas y centro de costo.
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
        <label class="text-sm sm:col-span-2 md:col-span-2">
          <span class="block text-slate-600">Cuenta <span class="text-red-500">*</span></span>
          <select [(ngModel)]="cuentaId"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">— Seleccioná una cuenta —</option>
            @for (c of cuentasMovimiento(); track c.id) {
              <option [value]="c.id">{{ c.codigo }} — {{ c.nombre }}</option>
            }
          </select>
        </label>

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

        <label class="text-sm sm:col-span-2 md:col-span-3">
          <span class="block text-slate-600">Centro de costo (opcional)</span>
          <select [(ngModel)]="centroCosto"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">— Todos —</option>
            @for (c of centrosCosto(); track c) {
              <option [value]="c">{{ c }}</option>
            }
          </select>
        </label>

        <div class="flex items-end">
          <button type="button" (click)="consultar()" [disabled]="cargando() || !cuentaId || !desde || !hasta"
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
             Encabezado del reporte
             ============================================================ -->
        <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p class="text-sm text-slate-700">
            <strong>{{ r.cuenta.codigo }} — {{ r.cuenta.nombre }}</strong>
            <span class="ml-2 text-xs text-slate-500">Naturaleza: {{ r.cuenta.naturaleza }}</span>
          </p>
          <p class="text-xs text-slate-500">
            <strong class="text-slate-700">Filtros aplicados:</strong> Del {{ formatearFecha(r.desde) }} al {{ formatearFecha(r.hasta) }}
            · Centro de costo: <strong>{{ r.centroCosto || 'Todos' }}</strong>
          </p>
          @if (filtrosPendientes()) {
            <p role="status" class="mt-2 text-xs text-amber-800">
              Hay cambios en los filtros. Pulsa Consultar para actualizar el informe y sus exportaciones.
            </p>
          }
          <button type="button" class="mt-3 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            [attr.aria-pressed]="vistaCuentaT()" (click)="vistaCuentaT.set(!vistaCuentaT())">
            {{ vistaCuentaT() ? 'Volver a movimientos' : 'Ver cuenta T' }}
          </button>
        </div>

        @if (vistaCuentaT()) {
          <section class="rounded-xl border border-slate-200 bg-white p-4" aria-labelledby="titulo-cuenta-t">
            <h2 id="titulo-cuenta-t" class="border-b-2 border-slate-400 pb-2 text-center font-semibold">Cuenta T · {{ r.cuenta.codigo }} {{ r.cuenta.nombre }}</h2>
            <p class="my-3 text-sm text-slate-700">{{ etiquetaSaldoAnterior(r.desde) }}
              <strong>{{ importeEnCuentaT(r.saldoInicial, r.cuenta.naturaleza) }}</strong>
            </p>
            <div class="grid grid-cols-2 divide-x divide-slate-300 border-y border-slate-200">
              @for (lado of ladosCuentaT; track lado.campo) {
                <div class="min-w-0 px-2 py-3 sm:px-4">
                  <h3 class="text-center font-semibold">{{ lado.etiqueta }}</h3>
                  <ul class="mt-2 space-y-2 text-sm">
                    @for (m of movimientosCuentaT()[lado.campo]; track $index) {
                      <li class="flex flex-wrap justify-between gap-x-2 border-b border-slate-100 pb-1">
                        <span class="min-w-0 break-words text-slate-600">{{ formatearFecha(m.fecha) }} ·
                          <a class="underline" routerLink="/libro-diario" [queryParams]="enlaceAsiento(r, m.fecha, m.numero)">#{{ m.numero }}</a>
                          <span class="block">{{ m.glosa }}</span>
                        </span>
                        <span class="font-mono tabular-nums">{{ m[lado.campo] | number:'1.2-2' }}</span>
                      </li>
                    } @empty {
                      <li class="text-center text-slate-500">Sin movimientos</li>
                    }
                  </ul>
                  <p class="mt-3 flex flex-wrap justify-between gap-x-2 border-t border-slate-300 pt-2 text-sm font-semibold">
                    <span>Total {{ lado.etiqueta }}</span>
                    <span class="font-mono tabular-nums">{{ (lado.campo === 'debe' ? r.totalDebe : r.totalHaber) | number:'1.2-2' }}</span>
                  </p>
                </div>
              }
            </div>
            <p class="mt-3 text-sm">Saldo final <strong>{{ importeEnCuentaT(r.saldoFinal, r.cuenta.naturaleza) }}</strong></p>
          </section>
        } @else {
        <!-- ============================================================
             Vista desktop: tabla (≥ lg)
             ============================================================ -->
        <div class="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm lg:block">
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th class="px-3 py-2">Fecha</th>
                <th class="px-3 py-2">#</th>
                <th class="px-3 py-2">Glosa</th>
                <th class="px-3 py-2 text-right">Debe</th>
                <th class="px-3 py-2 text-right">Haber</th>
                <th class="px-3 py-2 text-right">Saldo</th>
              </tr>
            </thead>
            <tbody>
              <tr class="border-t border-slate-100 bg-slate-50">
                <td colspan="5" class="px-3 py-2 text-xs italic text-slate-600">
                  {{ etiquetaSaldoAnterior(r.desde) }}
                </td>
                <td class="px-3 py-2 text-right font-mono font-semibold text-slate-800">
                  {{ r.saldoInicial | number: '1.2-2' }}
                </td>
              </tr>
              @for (m of r.movimientos; track $index) {
                <tr class="border-t border-slate-100 hover:bg-slate-50">
                  <td class="px-3 py-2 text-slate-700">{{ formatearFecha(m.fecha) }}</td>
                  <td class="px-3 py-2 font-mono text-slate-600"><a routerLink="/libro-diario" [queryParams]="enlaceAsiento(r, m.fecha, m.numero)"
                    class="font-mono text-sky-800 underline" [attr.aria-label]="'Abrir asiento ' + m.numero">#{{ m.numero }}</a></td>
                  <td class="px-3 py-2 text-slate-700">{{ m.glosa }}</td>
                  <td class="px-3 py-2 text-right font-mono text-slate-700">
                    {{ m.debe > 0 ? (m.debe | number: '1.2-2') : '—' }}
                  </td>
                  <td class="px-3 py-2 text-right font-mono text-slate-700">
                    {{ m.haber > 0 ? (m.haber | number: '1.2-2') : '—' }}
                  </td>
                  <td class="px-3 py-2 text-right font-mono font-semibold text-slate-900">
                    {{ m.saldoAcumulado | number: '1.2-2' }}
                  </td>
                </tr>
              }
              @if (r.movimientos.length === 0) {
                <tr class="border-t border-slate-100">
                  <td colspan="6" class="px-3 py-4 text-center text-sm italic text-slate-500">
                    Sin movimientos en el rango seleccionado.
                  </td>
                </tr>
              }
              <tr class="border-t-2 border-slate-800 bg-slate-100">
                <td colspan="3" class="px-3 py-2 text-sm font-semibold text-slate-800">TOTALES</td>
                <td class="px-3 py-2 text-right font-mono font-bold text-slate-900">
                  {{ r.totalDebe | number: '1.2-2' }}
                </td>
                <td class="px-3 py-2 text-right font-mono font-bold text-slate-900">
                  {{ r.totalHaber | number: '1.2-2' }}
                </td>
                <td class="px-3 py-2 text-right font-mono font-bold text-slate-900">
                  {{ r.saldoFinal | number: '1.2-2' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- ============================================================
             Vista móvil/tablet: cards apiladas (< lg)
             ============================================================ -->
        <div class="space-y-2 lg:hidden">
          <!-- Saldo inicial -->
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 shadow-sm">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs italic text-slate-600">{{ etiquetaSaldoAnterior(r.desde) }}</span>
              <span class="shrink-0 font-mono font-semibold text-slate-800">
                {{ r.saldoInicial | number: '1.2-2' }}
              </span>
            </div>
          </div>

          <!-- Movimientos -->
          @for (m of r.movimientos; track $index) {
            <div class="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0 flex-1">
                  <p class="text-xs text-slate-500">
                    {{ formatearFecha(m.fecha) }} · <a routerLink="/libro-diario" [queryParams]="enlaceAsiento(r, m.fecha, m.numero)"
                    class="font-mono text-sky-800 underline" [attr.aria-label]="'Abrir asiento ' + m.numero">#{{ m.numero }}</a>
                  </p>
                  <p class="mt-0.5 text-sm text-slate-800">{{ m.glosa }}</p>
                </div>
                <div class="shrink-0 text-right">
                  <p class="text-[10px] uppercase tracking-wide text-slate-400">Saldo</p>
                  <p class="font-mono text-sm font-semibold text-slate-900">
                    {{ m.saldoAcumulado | number: '1.2-2' }}
                  </p>
                </div>
              </div>
              <div class="mt-2 grid grid-cols-2 gap-2 text-xs">
                <div class="flex items-center justify-between rounded-lg bg-slate-50 px-2 py-1">
                  <span class="text-slate-500">Debe</span>
                  <span class="font-mono text-slate-700">
                    {{ m.debe > 0 ? (m.debe | number: '1.2-2') : '—' }}
                  </span>
                </div>
                <div class="flex items-center justify-between rounded-lg bg-slate-50 px-2 py-1">
                  <span class="text-slate-500">Haber</span>
                  <span class="font-mono text-slate-700">
                    {{ m.haber > 0 ? (m.haber | number: '1.2-2') : '—' }}
                  </span>
                </div>
              </div>
            </div>
          }

          @if (r.movimientos.length === 0) {
            <p class="rounded-xl border border-slate-200 bg-white p-5 text-center text-sm italic text-slate-500 shadow-sm">
              Sin movimientos en el rango seleccionado.
            </p>
          }

          <!-- Totales -->
          <div class="rounded-xl border-2 border-slate-800 bg-slate-100 p-3 shadow-sm">
            <p class="text-xs font-semibold uppercase tracking-wide text-slate-800">Totales</p>
            <div class="mt-2 space-y-1 text-sm">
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
              <div class="flex items-center justify-between border-t border-slate-300 pt-1">
                <span class="font-semibold text-slate-700">Saldo final</span>
                <span class="font-mono font-bold text-slate-900">
                  {{ r.saldoFinal | number: '1.2-2' }}
                </span>
              </div>
            </div>
          </div>
        </div>
        }
      } @else if (!cargando()) {
        <div class="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Seleccioná una cuenta, un rango de fechas y presioná <strong>Consultar</strong>.
        </div>
      }
    </div>
  `,
})
export class LibroMayorComponent {
  private readonly api = inject(LibroMayorService);
  private readonly planCuentasApi = inject(PlanCuentasService);
  private readonly reportesApi = inject(ReportesService);
  private readonly destroyRef = inject(DestroyRef);

  readonly cuentas = signal<PlanCuenta[]>([]);
  readonly centrosCosto = signal<string[]>([]);
  readonly reporte = signal<LibroMayor | null>(null);
  readonly vistaCuentaT = signal(false);
  readonly ladosCuentaT = [{ campo: 'debe', etiqueta: 'Debe' }, { campo: 'haber', etiqueta: 'Haber' }] as const;
  readonly movimientosCuentaT = computed(() => {
    const movimientos = this.reporte()?.movimientos ?? [];
    return { debe: movimientos.filter(m => m.debe !== 0), haber: movimientos.filter(m => m.haber !== 0) };
  });

  importeEnCuentaT(saldo: number, naturaleza: string): string {
    const netoDebe = naturaleza === 'ACREEDORA' ? -saldo : saldo;
    const importe = new Intl.NumberFormat('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(netoDebe));
    return netoDebe === 0 ? importe : `${importe} ${netoDebe > 0 ? 'deudor' : 'acreedor'}`;
  }
  readonly cargando = signal(false);
  readonly error = signal<string | null>(null);
  readonly exportando = signal<'pdf' | 'xlsx' | null>(null);

  cuentaId = '';
  /** M10-1: etiqueta de la línea de apertura (misma regla que el PDF y el Excel). */
  readonly etiquetaSaldoAnterior = etiquetaSaldoAnterior;
  desde = primerDiaAnioISO();
  hasta = hoyISO();
  centroCosto = '';

  readonly cuentasMovimiento = computed(() =>
    this.cuentas().filter((c) => c.aceptaMovimiento !== false && c.activo),
  );

  private readonly route = inject(ActivatedRoute, { optional: true });

  constructor() {
    const params = this.route?.snapshot.queryParamMap;
    const cuenta = params?.get('cuenta') ?? null;
    const desde = params?.get('desde') ?? null;
    const hasta = params?.get('hasta') ?? null;
    if (cuenta && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(cuenta)
        && esFechaIso(desde) && esFechaIso(hasta) && desde <= hasta) {
      this.cuentaId = cuenta;
      this.desde = desde;
      this.hasta = hasta;
      this.centroCosto = params?.get('centroCosto') ?? '';
      this.consultar();
    }
    this.cargarCuentas();
    this.cargarCentrosCosto();
  }

  private cargarCuentas(): void {
    this.planCuentasApi.listar().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (cs) => this.cuentas.set(cs),
      error: () => this.cuentas.set([]),
    });
  }

  private cargarCentrosCosto(): void {
    this.reportesApi.centrosCosto().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (cs: string[]) => this.centrosCosto.set(cs),
      error: () => this.centrosCosto.set([]),
    });
  }

  enlaceAsiento(r: LibroMayor, fecha: string, numero: number) {
    return {
      cuenta: r.cuenta.id, desde: r.desde, hasta: r.hasta, centroCosto: r.centroCosto,
      fechaAsiento: fecha.slice(0, 10), numero,
    };
  }

  filtrosPendientes(): boolean {
    const r = this.reporte();
    return !!r && (r.desde !== this.desde ||
      r.hasta !== this.hasta ||
      (r.centroCosto || '') !== this.centroCosto ||
      r.cuenta.id !== this.cuentaId);
  }

  consultar(): void {
    if (!this.cuentaId || !this.desde || !this.hasta) return;
    if (this.cargando()) return;
    this.cargando.set(true);
    this.error.set(null);
    this.reporte.set(null);

    const filtros: FiltrosLibroMayor = {
      cuentaId: this.cuentaId,
      desde: this.desde,
      hasta: this.hasta,
      centroCosto: this.centroCosto || null,
    };

    this.api.consultar(filtros).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.reporte.set(r);
        this.cargando.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(this.mensaje(err, 'No se pudo generar el Libro Mayor'));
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

    const filtros: FiltrosLibroMayor = {
      cuentaId: reporte.cuenta.id,
      desde: reporte.desde.slice(0, 10),
      hasta: reporte.hasta.slice(0, 10),
      centroCosto: reporte.centroCosto,
    };

    const obs$ = formato === 'pdf'
      ? this.api.exportarPdf(filtros)
      : this.api.exportarExcel(filtros);

    obs$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (blob) => {
        const ext = formato === 'pdf' ? 'pdf' : 'xlsx';
        this.api.descargar(blob, `libro-mayor-${filtros.desde}_${filtros.hasta}.${ext}`);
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
