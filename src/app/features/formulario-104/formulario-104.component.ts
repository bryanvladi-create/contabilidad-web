import { FilaGrafico, GraficoFinancieroComponent } from '../../shared/visualizacion/grafico-financiero.component';
import { CompensacionIvaComponent } from './compensacion-iva.component';
import { DecimalPipe } from '@angular/common';
import { EsqueletoComponent } from '../../shared/esqueleto.component';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { API_URL } from '../../core/api.config';

interface CuentaIva {
  id: string;
  codigo: string;
  nombre: string;
  tipo: 'IVA_COMPRAS' | 'IVA_VENTAS';
  debe: string;
  haber: string;
  neto: string;
  movimientos: number;
}

interface Resumen {
  periodo: string;
  cuentas: CuentaIva[];
}

interface Movimiento {
  id: string;
  numero: string;
  fecha: string;
  glosa: string;
  debe: string;
  haber: string;
}

interface PaginaMovimientos {
  pagina: number;
  hayMas: boolean;
  movimientos: Movimiento[];
}

interface VistaPrevia {
  periodo: string;
  basesBrutas: { casilleroBase: string; base: string; ivaDeclaradoEnDocumentos: string }[];
  basesNetas: { casilleroBaseBruta: string; baseNeta: string; ivaNetoEnDocumentos: string }[];
  notasAplicadas: { referencia: string; referenciaFactura: string; casilleroBaseBruta: string; base: string; iva: string }[];
  pendientes: { referencia: string; motivo: string }[];
  insumosLiquidacion?: Record<string, { valor: string }>;
  liquidacionOrdinaria?: {
    estado: 'ESTIMACION' | 'PENDIENTE';
    motivos?: string[];
    casillerosEstimados?: Record<string, string>;
    saldoTotalFavor?: string;
    desglosePendiente?: string;
    cotejoBorrador?: {
      estado: 'CONSISTENTE' | 'CON_DIFERENCIAS';
      reparto: 'LIMITES_Y_TOTAL' | 'COMPARACION_EXACTA';
      diferencias: { casillero: string; esperado?: string; maximoDisponible?: string; informado: string }[];
    };
  };
}

const GRUPOS_IVA = [
  { nombre: 'Compras', tipo: 'IVA_COMPRAS', casilleros: ['500', '501', '502', '507', '531', '532'] },
  { nombre: 'Ventas', tipo: 'IVA_VENTAS', casilleros: ['401', '403', '405', '431'] },
] as const;

function centavos(importe: string): bigint {
  return BigInt(importe.replace('.', ''));
}

function usd(importe: bigint): string {
  const negativo = importe < 0n;
  const magnitud = negativo ? -importe : importe;
  return `${negativo ? '−' : ''}${(magnitud / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${(magnitud % 100n).toString().padStart(2, '0')}`;
}

type Tarea = 'comparacion' | 'resumen' | 'detalle' | 'vista' | 'archivo';

const PERIODO_MENSUAL = /^(?:20\d{2}|2100)-(0[1-9]|1[0-2])$/;
const MAXIMO_JSON = 2_000_000;

function mesActual(): string {
  const partes = new Intl.DateTimeFormat('es-EC', {
    timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit',
  }).formatToParts();
  const anio = partes.find((parte) => parte.type === 'year')?.value;
  const mes = partes.find((parte) => parte.type === 'month')?.value;
  return anio && mes ? `${anio}-${mes}` : '';
}

const ENDPOINT = `${API_URL}/reportes/formulario-104`;

@Component({
  selector: 'app-formulario-104',
  standalone: true,
  imports: [GraficoFinancieroComponent, DecimalPipe, EsqueletoComponent, FormsModule, CompensacionIvaComponent],
  templateUrl: './formulario-104.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Formulario104Component {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);

  periodo = mesActual();
  periodoComparacion = '';
  readonly resumenAnterior = signal<Resumen | null>(null);
  json = '';
  readonly resumen = signal<Resumen | null>(null);
  readonly cuenta = signal<CuentaIva | null>(null);
  readonly detalle = signal<PaginaMovimientos | null>(null);
  readonly vista = signal<VistaPrevia | null>(null);
  readonly ocupado = signal<Tarea | null>(null);
  readonly error = signal('');

  readonly comparacionContable = computed<FilaGrafico[]>(() => {
    const resumen = this.resumen();
    if (!resumen) return [];
    const anterior = this.resumenAnterior();
    return GRUPOS_IVA.map((grupo) => {
      const saldo = (resultado: Resumen): bigint | null => {
        const cuentas = resultado.cuentas.filter((cuenta) => cuenta.tipo === grupo.tipo);
        return cuentas.some((cuenta) => cuenta.movimientos > 0)
          ? cuentas.reduce((suma, cuenta) => suma + centavos(cuenta.neto), 0n) : null;
      };
      const importes = [saldo(resumen), ...(anterior ? [saldo(anterior)] : [])];
      return {
        etiqueta: grupo.nombre,
        valores: importes.map((importe) => importe == null ? null : Number(importe) / 100),
        importesExactos: importes.map((importe) => importe == null ? null : usd(importe)),
      };
    });
  });

  readonly cotejoIva = computed(() => {
    const contabilidad = this.resumen();
    const auxiliar = this.vista();
    if (!contabilidad || !auxiliar || contabilidad.periodo !== auxiliar.periodo) return null;
    return {
      periodo: contabilidad.periodo,
      pendientes: auxiliar.pendientes.length,
      filas: GRUPOS_IVA.map((grupo) => {
        const cuentas = contabilidad.cuentas.filter((cuenta) => cuenta.tipo === grupo.tipo);
        const bloques = auxiliar.basesNetas.filter((bloque) =>
          (grupo.casilleros as readonly string[]).includes(bloque.casilleroBaseBruta));
        const registrado = cuentas.reduce((suma, cuenta) => suma + centavos(cuenta.neto), 0n);
        const documental = bloques.reduce((suma, bloque) => suma + centavos(bloque.ivaNetoEnDocumentos), 0n);
        const diferencia = registrado - documental;
        return {
          nombre: grupo.nombre,
          registrado: cuentas.length ? usd(registrado) : null,
          documental: bloques.length ? usd(documental) : null,
          diferencia: cuentas.length && bloques.length && !auxiliar.pendientes.length ? usd(diferencia) : null,
          coincide: diferencia === 0n,
        };
      }),
    };
  });

  irAlDetalle(id: 'iva-contabilizado' | 'iva-documental'): void {
    const destino = this.elemento.nativeElement.querySelector<HTMLElement>('#' + id);
    destino?.focus({ preventScroll: true });
    destino?.scrollIntoView({ block: 'start' });
  }

  cambiarPeriodo(periodo: string): void {
    this.periodo = periodo;
    this.periodoComparacion = '';
    this.resumenAnterior.set(null);
    this.resumen.set(null);
    this.cuenta.set(null);
    this.detalle.set(null);
    this.vista.set(null);
    this.error.set('');
  }

  consultar(): void {
    if (!PERIODO_MENSUAL.test(this.periodo) || this.ocupado()) return;
    this.resumenAnterior.set(null);
    this.cuenta.set(null);
    this.detalle.set(null);
    this.cargar('resumen', this.http.get<Resumen>(ENDPOINT, { params: { periodo: this.periodo } }),
      (resultado) => this.resumen.set(resultado));
  }

  consultarComparacion(): void {
    const actual = this.resumen()?.periodo;
    const periodo = this.periodoComparacion;
    if (!actual || !PERIODO_MENSUAL.test(periodo) || periodo === actual || this.ocupado()) return;
    this.resumenAnterior.set(null);
    this.cargar('comparacion', this.http.get<Resumen>(ENDPOINT, { params: { periodo } }),
      (resultado) => this.resumenAnterior.set(resultado));
  }

  verMovimientos(cuenta: CuentaIva, pagina = 1): void {
    const periodo = this.resumen()?.periodo;
    if (!periodo || this.ocupado()) return;
    if (cuenta.id !== this.cuenta()?.id) this.detalle.set(null);
    this.cuenta.set(cuenta);
    this.cargar('detalle', this.http.get<PaginaMovimientos>(`${ENDPOINT}/movimientos`, {
      params: { periodo, cuentaId: cuenta.id, pagina },
    }), (resultado) => this.detalle.set(resultado));
  }

  cambiarJson(texto: string): void {
    this.json = texto;
    this.vista.set(null);
    this.error.set('');
  }

  async abrirJson(evento: Event): Promise<void> {
    const control = evento.target as HTMLInputElement;
    const archivo = control.files?.item(0);
    control.value = '';
    if (!archivo || this.ocupado()) return;
    if (archivo.size > MAXIMO_JSON) {
      this.error.set('El archivo JSON debe ocupar como máximo 2 MB.');
      return;
    }
    this.ocupado.set('archivo');
    try {
      this.cambiarJson(await archivo.text());
    } catch {
      this.error.set('No se pudo leer el archivo JSON.');
    } finally {
      this.ocupado.set(null);
    }
  }

  usarEjemplo(): void {
    if (!PERIODO_MENSUAL.test(this.periodo) || this.ocupado()) return;
    this.cambiarJson(JSON.stringify({
      periodo: this.periodo,
      comprobantes: [{
        referencia: 'EJEMPLO-001',
        clase: 'FACTURA',
        sentido: 'VENTA_LOCAL',
        fechaEmision: `${this.periodo}-01`,
        activoFijo: false,
        iva: [{ codigoPorcentaje: '0', baseImponible: '100.00', valor: '0.00' }],
        derechoCredito: false,
      }],
    }, null, 2));
  }

  previsualizar(): void {
    if (this.ocupado()) return;
    if (new TextEncoder().encode(this.json).length > MAXIMO_JSON) {
      this.error.set('El contenido JSON debe ocupar como máximo 2 MB.');
      return;
    }
    let entrada: unknown;
    try {
      entrada = JSON.parse(this.json.replace(/^\uFEFF/, ''));
    } catch {
      this.error.set('El contenido debe ser un JSON válido.');
      return;
    }
    if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada) ||
        (entrada as { periodo?: unknown }).periodo !== this.periodo) {
      this.error.set('El JSON debe indicar el mismo período seleccionado.');
      return;
    }
    this.cargar('vista', this.http.post<VistaPrevia>(`${ENDPOINT}/vista-previa`, entrada),
      (resultado) => this.vista.set(resultado));
  }

  casilleros(campos: Record<string, unknown> | undefined): string[] {
    return Object.keys(campos ?? {});
  }

  private cargar<T>(tarea: Tarea,
    peticion: Observable<T>, recibir: (resultado: T) => void): void {
    this.error.set('');
    this.ocupado.set(tarea);
    peticion.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (resultado) => {
        recibir(resultado);
        this.ocupado.set(null);
      },
      error: (error: HttpErrorResponse) => {
        const mensaje = error.error?.message;
        this.error.set(typeof mensaje === 'string' ? mensaje : 'No se pudo completar la consulta de IVA.');
        this.ocupado.set(null);
      },
    });
  }
}
