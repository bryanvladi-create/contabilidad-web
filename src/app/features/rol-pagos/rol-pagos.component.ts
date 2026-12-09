import { DecimalPipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { API_URL } from '../../core/api.config';
import { AuthService } from '../../core/auth.service';
import { RelojService } from '../../core/reloj.service';
import { puedeAccederPorRol } from '../../core/rol.guard';
import { formatearFechaCalendario } from '../../shared/fecha-calendario';
import { PlanCuenta, PlanCuentasService } from '../plan-cuentas/plan-cuentas.service';
import { ClaveCuentaRol, sugerirCuentasRol } from './rol-pagos.cuentas';
import { FilaRol, leerRolCsv, PLANTILLA_ROL, resumirRol } from './rol-pagos.csv';

interface RolContabilizado {
  id: string;
  periodo: string;
  cantidad: number;
  fecha: string;
  totales: FilaRol;
  numeroAsiento: string;
  estadoAsiento: string;
}

function mensaje(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) return error instanceof Error ? error.message : 'Error al procesar el archivo.';
  const detalle = error.error?.message;
  if (typeof detalle === 'string') return detalle;
  if (Array.isArray(detalle)) return detalle.join(' · ');
  return 'No se pudo completar la operación. Intenta nuevamente.';
}

@Component({
  selector: 'app-rol-pagos',
  imports: [FormsModule, DecimalPipe, RouterLink],
  templateUrl: './rol-pagos.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RolPagosComponent {
  private readonly api = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);
  private readonly plan = inject(PlanCuentasService);
  private readonly destroy = inject(DestroyRef);
  private readonly url = API_URL + '/rol-pagos';
  private lectura = 0;
  private empresa: string | null = null;

  readonly historial = signal<RolContabilizado[]>([]);
  readonly catalogo = signal<PlanCuenta[]>([]);
  readonly filas = signal<FilaRol[]>([]);
  readonly guardando = signal(false);
  readonly consultando = signal(false);
  readonly error = signal('');
  readonly aviso = signal('');
  readonly puedeEscribir = computed(() =>
    puedeAccederPorRol(this.auth.usuario(), ['CONTADOR'], false, true, this.reloj.ahora()));
  readonly sugerencias = computed(() => sugerirCuentasRol(this.catalogo()));
  readonly totales = computed(() => resumirRol(this.filas()));
  readonly lineas = computed(() => {
    const t = this.totales();
    const lineas: { clave: ClaveCuentaRol; concepto: string; debe: number; haber: number }[] = [
      { clave: 'remuneracion', concepto: 'Remuneración', debe: t.remuneracion, haber: 0 },
      { clave: 'beneficios', concepto: 'Beneficios incluidos en el rol', debe: t.beneficios, haber: 0 },
      { clave: 'gastoPatronal', concepto: 'Gasto por aporte patronal', debe: t.aportePatronal, haber: 0 },
      { clave: 'iessPorPagar', concepto: 'Aportes al IESS por pagar', debe: 0, haber: t.aportePersonal + t.aportePatronal },
      { clave: 'rentaPorPagar', concepto: 'Retención de Renta por pagar', debe: 0, haber: t.retencionRenta },
      { clave: 'descuentosPorPagar', concepto: 'Otros descuentos por pagar', debe: 0, haber: t.otrosDescuentos },
      { clave: 'sueldosPorPagar', concepto: 'Sueldos por pagar', debe: 0, haber: t.liquido },
    ];
    return lineas.filter(linea => linea.debe || linea.haber);
  });

  readonly formatearFecha = formatearFechaCalendario;
  readonly plantilla = 'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFF' + PLANTILLA_ROL);
  periodo = '';
  fecha = '';
  cuentas: Partial<Record<ClaveCuentaRol, string>> = {};

  constructor() {
    effect(() => {
      const empresa = this.auth.usuario()?.empresaId ?? null;
      if (empresa === this.empresa) return;
      this.empresa = empresa;
      ++this.lectura;
      this.filas.set([]);
      this.catalogo.set([]);
      this.historial.set([]);
      this.guardando.set(false);
      this.consultando.set(false);
      this.error.set('');
      this.aviso.set('');
      this.cuentas = {};
      this.periodo = '';
      this.fecha = '';
      if (!empresa) return;
      this.consultar();
      if (this.puedeEscribir()) this.plan.listar().pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next: cuentas => {
          if (empresa !== this.auth.usuario()?.empresaId) return;
          this.catalogo.set(cuentas.filter(cuenta => cuenta.activo && cuenta.aceptaMovimiento));
          this.aplicarSugerencias();
        },
        error: err => { if (empresa === this.empresa) this.error.set(mensaje(err)); },
      });
    });
  }

  consultar(): void {
    const empresa = this.empresa;
    if (!empresa || this.consultando()) return;
    this.consultando.set(true);
    this.api.get<RolContabilizado[]>(this.url).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: historial => {
        if (empresa !== this.empresa) return;
        this.historial.set(historial);
        this.consultando.set(false);
      },
      error: err => {
        if (empresa !== this.empresa) return;
        this.consultando.set(false);
        this.error.set(mensaje(err));
      },
    });
  }

  cambiarPeriodo(periodo: string): void {
    this.periodo = periodo;
    this.fecha = '';
    if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(periodo)) return;
    const [anio, mes] = periodo.split('-').map(Number);
    this.fecha = new Date(Date.UTC(anio, mes, 0)).toISOString().slice(0, 10);
  }

  async importar(entrada: HTMLInputElement): Promise<void> {
    const archivo = entrada.files?.[0];
    entrada.value = '';
    if (!archivo || this.guardando() || !this.puedeEscribir()) return;
    const lectura = ++this.lectura;
    this.filas.set([]);
    this.aviso.set('');
    this.error.set('');
    try {
      if (archivo.size > 256 * 1024) throw new Error('El archivo no puede superar 256 KiB.');
      const texto = await archivo.text();
      if (lectura !== this.lectura) return;
      this.filas.set(leerRolCsv(texto));
      this.aplicarSugerencias();
    } catch (err) {
      if (lectura === this.lectura) this.error.set(mensaje(err));
    }
  }

  private aplicarSugerencias(): void {
    const sugerencias = this.sugerencias();
    for (const { clave } of this.lineas()) {
      const sugerencia = sugerencias[clave];
      if (sugerencia) this.cuentas[clave] ??= sugerencia.cuentaId;
    }
  }

  descartar(): void {
    ++this.lectura;
    this.filas.set([]);
    this.cuentas = {};
    this.error.set('');
  }

  contabilizar(): void {
    const empresa = this.empresa;
    if (!empresa || !this.puedeEscribir() || !this.listo() || this.guardando()) return;
    const cuentas = Object.fromEntries(this.lineas().map(linea => [linea.clave, this.cuentas[linea.clave]]));
    this.guardando.set(true);
    this.error.set('');
    this.aviso.set('');
    this.api.post<RolContabilizado>(this.url, {
      periodo: this.periodo, fecha: this.fecha, filas: this.filas(), cuentas,
    }).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: rol => {
        if (empresa !== this.empresa) return;
        this.guardando.set(false);
        this.descartar();
        this.aviso.set(`Rol contabilizado en el asiento #${rol.numeroAsiento}.`);
        this.historial.update(historial => [rol, ...historial.filter(r => r.id !== rol.id)]
          .sort((a, b) => b.periodo.localeCompare(a.periodo)).slice(0, 120));
      },
      error: err => {
        if (empresa !== this.empresa) return;
        this.guardando.set(false);
        this.error.set(mensaje(err));
      },
    });
  }

  listo(): boolean {
    return !!this.filas().length && !!this.fecha && this.fecha.slice(0, 7) === this.periodo &&
      this.lineas().every(linea => !!this.cuentas[linea.clave]);
  }
}
