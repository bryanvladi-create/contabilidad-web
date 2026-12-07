import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription, catchError, forkJoin, from, map, mergeMap, of, toArray } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { EsqueletoComponent } from '../../shared/esqueleto.component';
import { RangoFechas, RangoRapidoComponent, esFechaIso } from '../../shared/rango-rapido.component';
import { FilaGrafico, GraficoFinancieroComponent } from '../../shared/visualizacion/grafico-financiero.component';
import { BalanceGeneral, EstadoResultados, ReportesService } from '../reportes/reportes.service';
import { Empresa, EmpresaService } from './empresa.service';

function hoyEcuador(): string {
  const partes = new Intl.DateTimeFormat('es-EC', {
    timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts();
  const campo = (tipo: string) => partes.find((parte) => parte.type === tipo)?.value;
  return `${campo('year')}-${campo('month')}-${campo('day')}`;
}

/** Como máximo los doce meses más recientes dentro del rango aplicado. */
export function mesesDelRango({ desde, hasta }: RangoFechas): RangoFechas[] {
  const cursor = new Date(hasta.slice(0, 7) + '-01T00:00:00Z');
  const rangos: RangoFechas[] = [];
  for (let i = 0; i < 12; i++) {
    const inicio = cursor.toISOString().slice(0, 10);
    if (inicio.slice(0, 7) < desde.slice(0, 7)) break;
    const fin = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
    rangos.unshift({ desde: inicio < desde ? desde : inicio, hasta: fin > hasta ? hasta : fin });
    cursor.setUTCMonth(cursor.getUTCMonth() - 1);
  }
  return rangos;
}

interface MesConsultado {
  rango: RangoFechas;
  reporte: EstadoResultados | null;
}

@Component({
  selector: 'app-dashboard',
  imports: [DecimalPipe, EsqueletoComponent, FormsModule, RouterLink, RangoRapidoComponent, GraficoFinancieroComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.component.html',
})
export class DashboardComponent {
  readonly auth = inject(AuthService);
  private readonly empresaService = inject(EmpresaService);
  private readonly reportesApi = inject(ReportesService);
  private readonly destroyRef = inject(DestroyRef);
  private resumenPeticion?: Subscription;
  private mensualPeticion?: Subscription;

  readonly sinEmpresaActiva = computed(() => !this.auth.usuario()?.empresaId);
  readonly empresa = signal<Empresa | null>(null);
  readonly error = signal<string | null>(null);
  readonly hoy = hoyEcuador();
  desde = this.hoy.slice(0, 4) + '-01-01';
  hasta = this.hoy;
  readonly rangoAplicado = signal<RangoFechas | null>(null);
  readonly balance = signal<BalanceGeneral | null>(null);
  readonly resultados = signal<EstadoResultados | null>(null);
  readonly cargandoFinanzas = signal(false);
  readonly errorFinanzas = signal('');
  readonly cargandoSerie = signal(false);
  readonly compararMeses = signal(false);
  readonly meses = signal<MesConsultado[]>([]);
  readonly erroresMeses = computed(() => this.meses().filter((mes) => !mes.reporte).length);
  readonly serieIngresosGastos = computed<FilaGrafico[]>(() => this.meses().map(({ rango, reporte }) => ({
    etiqueta: rango.desde.slice(0, 7),
    detalleEtiqueta: rango.desde + ' a ' + rango.hasta,
    valores: reporte ? [reporte.ingresos.total, reporte.totalGastos ?? null] : [null, null],
  })));
  readonly serieResultado = computed<FilaGrafico[]>(() => this.meses().map(({ rango, reporte }) => ({
    etiqueta: rango.desde.slice(0, 7),
    detalleEtiqueta: rango.desde + ' a ' + rango.hasta,
    valores: [reporte?.utilidadNeta ?? null, ...(this.compararMeses() ? [reporte?.comparativo?.utilidadNeta ?? null] : [])],
  })));
  readonly categoriasGasto = computed<FilaGrafico[]>(() => {
    const categorias = this.resultados()?.gastos.categorias ?? [];
    const filas = [...categorias].sort((a, b) => Math.abs(b.subtotal) - Math.abs(a.subtotal));
    if (filas.length > 6 && filas.every((fila) => fila.subtotal >= 0)) {
      const resto = filas.slice(5).reduce((suma, fila) => suma + Math.round(fila.subtotal * 100), 0);
      return [...filas.slice(0, 5).map((fila) => ({ etiqueta: fila.etiqueta, valores: [fila.subtotal] })),
        { etiqueta: 'Otras categorías', valores: [resto / 100] }];
    }
    return filas.map((fila) => ({ etiqueta: fila.etiqueta, valores: [fila.subtotal] }));
  });
  readonly indicadores = computed(() => {
    const b = this.balance();
    const r = this.resultados();
    return [
      { nombre: 'Activos', valor: b?.activo.total, fecha: b?.corteAl, grupo: 'posición' },
      { nombre: 'Pasivos', valor: b?.pasivo.total, fecha: b?.corteAl, grupo: 'posición' },
      { nombre: 'Patrimonio', valor: b?.patrimonio.total, fecha: b?.corteAl, grupo: 'posición' },
      { nombre: 'Ingresos', valor: r?.ingresos.total, grupo: 'resultado' },
      { nombre: 'Gastos totales', valor: r?.totalGastos, grupo: 'resultado' },
      { nombre: 'Resultado neto', valor: r?.utilidadNeta, grupo: 'resultado' },
    ];
  });

  constructor() {
    if (this.sinEmpresaActiva()) return;
    this.empresaService.obtenerMia().pipe(takeUntilDestroyed()).subscribe({
      next: (empresa) => this.empresa.set(empresa),
      error: () => this.error.set('No se pudo cargar la información de la empresa.'),
    });
    this.consultar();
  }

  consultar(): void {
    const api = this.reportesApi;
    if (this.sinEmpresaActiva()) return;
    const desde = this.desde;
    const hasta = this.hasta;
    if (!esFechaIso(desde) || !esFechaIso(hasta) || desde > hasta) {
      this.errorFinanzas.set('Indica un rango de fechas válido.');
      return;
    }
    this.resumenPeticion?.unsubscribe();
    this.mensualPeticion?.unsubscribe();
    this.cargandoSerie.set(false);
    this.meses.set([]);
    this.cargandoFinanzas.set(true);
    this.errorFinanzas.set('');
    this.rangoAplicado.set({ desde, hasta });
    this.resumenPeticion = forkJoin({
      balance: api.balanceGeneral(hasta).pipe(catchError(() => of(null))),
      resultados: api.estadoResultados(desde, hasta).pipe(catchError(() => of(null))),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ balance, resultados }) => {
      this.balance.set(balance);
      this.resultados.set(resultados);
      if (!balance || !resultados) this.errorFinanzas.set('No fue posible completar los indicadores. Vuelve a consultar.');
      this.cargandoFinanzas.set(false);
    });
  }

  cargarSerie(comparar: boolean): void {
    const rango = this.rangoAplicado();
    const api = this.reportesApi;
    if (!rango || this.sinEmpresaActiva() || this.cargandoFinanzas() || this.cargandoSerie()) return;
    this.compararMeses.set(comparar);
    this.cargandoSerie.set(true);
    const rangos = mesesDelRango(rango);
    const resultadoAplicado = this.resultados();
    this.mensualPeticion = from(rangos).pipe(
      mergeMap((mes) => {
        const usarActual = !comparar && resultadoAplicado?.desde === mes.desde && resultadoAplicado?.hasta === mes.hasta;
        return (usarActual ? of(resultadoAplicado) : api.estadoResultados(mes.desde, mes.hasta, comparar)).pipe(
          map((reporte): MesConsultado => ({ rango: mes, reporte })),
          catchError(() => of({ rango: mes, reporte: null } satisfies MesConsultado)),
        );
      }, 2),
      toArray(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((meses) => {
      this.meses.set(meses.sort((a, b) => a.rango.desde.localeCompare(b.rango.desde)));
      this.cargandoSerie.set(false);
    });
  }
}
