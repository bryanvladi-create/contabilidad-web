import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Subject, catchError, filter, map, merge, of, switchMap, timer } from 'rxjs';
import { API_URL } from '../../core/api.config';
import { AuthService } from '../../core/auth.service';

type Vista = 'compras' | 'ventas' | 'antiguedad';
type Tramo = 'sinFecha' | 'vigente' | 'hasta30' | 'hasta60' | 'hasta90' | 'mas90';

interface Documento {
  id: string;
  numero: string;
  tipo: 'COMPRA' | 'VENTA';
  tercero: string;
  identificacion: string;
  ambiente: number;
  fecha: string;
  vencimiento: string | null;
  numeroAsiento: string;
  total: string;
  aplicado: string;
  retenido: string;
  devuelto: string;
  reembolsado: string;
  saldo: string;
  diasVencidos: number | null;
}

const titulos = { compras: 'Reporte de compras', ventas: 'Reporte de ventas', antiguedad: 'Antigüedad de saldos' };
const tramos: { id: Tramo; etiqueta: string }[] = [
  { id: 'vigente', etiqueta: 'Por vencer' },
  { id: 'hasta30', etiqueta: '1 a 30 días' },
  { id: 'hasta60', etiqueta: '31 a 60 días' },
  { id: 'hasta90', etiqueta: '61 a 90 días' },
  { id: 'mas90', etiqueta: 'Más de 90 días' },
  { id: 'sinFecha', etiqueta: 'Sin vencimiento' },
];

function tramo(documento: Documento): Tramo {
  const dias = documento.diasVencidos;
  if (dias === null) return 'sinFecha';
  if (dias === 0) return 'vigente';
  if (dias <= 30) return 'hasta30';
  if (dias <= 60) return 'hasta60';
  return dias <= 90 ? 'hasta90' : 'mas90';
}

function sumar(documentos: Documento[], campo: 'total' | 'saldo' | 'aplicado' | 'devuelto'): string {
  let centavos = 0n;
  for (const documento of documentos) {
    const [entero, fraccion = ''] = documento[campo].split('.');
    centavos += BigInt(entero + fraccion.padEnd(2, '0'));
  }
  const magnitud = (centavos < 0n ? -centavos : centavos).toString().padStart(3, '0');
  return (centavos < 0n ? '-' : '') + magnitud.slice(0, -2) + '.' + magnitud.slice(-2);
}

function textoCsv(texto: string): string {
  const normalizado = /^[\s\uFEFF]*[=+@\-]/.test(texto) ? "'" + texto : texto;
  return '"' + normalizado.replaceAll('"', '""') + '"';
}

@Component({
  selector: 'app-reportes-operativos',
  imports: [CurrencyPipe, DatePipe, FormsModule],
  templateUrl: './reportes-operativos.component.html',
  styleUrl: '../compras/facturas-compra.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportesOperativosComponent {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly recarga = new Subject<void>();
  readonly vista = inject(ActivatedRoute).snapshot.data['vista'] as Vista;
  readonly antiguedad = this.vista === 'antiguedad';
  readonly titulo = titulos[this.vista];
  readonly fechaLocal = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  desde = this.fechaLocal.slice(0, 8) + '01';
  corte = this.fechaLocal;
  readonly fechaConsultada = signal<{ corte: string; desde?: string } | null>(null);
  readonly documentos = signal<Documento[]>([]);
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly buscar = signal('');
  readonly tipo = signal<'VENTA' | 'COMPRA'>('VENTA');
  readonly ambiente = signal('');
  readonly soloVencidos = signal(false);
  readonly filas = computed(() => {
    const texto = this.buscar().trim().toLocaleLowerCase();
    return this.documentos().filter(d =>
      (!this.antiguedad || d.tipo === this.tipo()) &&
      (!this.ambiente() || String(d.ambiente) === this.ambiente()) &&
      (!this.soloVencidos() || (d.diasVencidos ?? 0) > 0) &&
      [d.numero, d.tercero, d.identificacion].some(v => v.toLocaleLowerCase().includes(texto)));
  });
  readonly resumen = computed(() => ({
    total: sumar(this.filas(), 'total'), aplicado: sumar(this.filas(), 'aplicado'),
    devuelto: sumar(this.filas(), 'devuelto'), saldo: sumar(this.filas(), 'saldo'),
  }));
  readonly saldosPorTramo = computed(() => tramos.map(t =>
    ({ ...t, saldo: sumar(this.filas().filter(d => tramo(d) === t.id), 'saldo') })));
  readonly etiquetaTramo = (d: Documento) => tramos.find(t => t.id === tramo(d))!.etiqueta;

  constructor() {
    merge(of(undefined), this.recarga, this.auth.empresaCambiando$).pipe(
      switchMap(() => {
        this.documentos.set([]);
        this.error.set('');
        this.fechaConsultada.set(null);
        if (!this.corte || (!this.antiguedad && (!this.desde || this.desde > this.corte))) {
          this.error.set('Revisa las fechas de la consulta.');
          this.cargando.set(false);
          return of(null);
        }
        const fechas = this.antiguedad ? { corte: this.corte } : { corte: this.corte, desde: this.desde };
        this.cargando.set(true);
        return timer(0).pipe(switchMap(() => this.http.get<Documento[]>(API_URL + '/reportes/operaciones',
          { params: { vista: this.vista, corte: fechas.corte, ...(fechas.desde ? { desde: fechas.desde } : {}) } })),
        map(documentos => ({ documentos, fechas })),
        catchError((error: HttpErrorResponse) => {
          this.error.set(typeof error.error?.message === 'string' ?
            error.error.message : 'No se pudo consultar el reporte. Comprueba que la API esté actualizada.');
          this.cargando.set(false);
          return of(null);
        }));
      }),
      filter(r => r !== null),
      takeUntilDestroyed(),
    ).subscribe(({ documentos, fechas }) => {
      this.documentos.set(documentos);
      this.fechaConsultada.set(fechas);
      this.cargando.set(false);
    });
  }

  consultar(): void { this.recarga.next(); }

  descargar(): void {
    const filtro = this.fechaConsultada();
    if (!filtro || !this.filas().length) return;
    const encabezados = ['Tipo', 'Factura', 'Asiento', 'Tercero', 'Identificación', 'Ambiente', 'Emisión',
      'Vencimiento', 'Total USD', 'Pagado o cobrado USD', 'Retenido USD', 'Devuelto USD', 'Reembolsado USD', 'Saldo USD', 'Días vencidos'];
    const lineas = this.filas().map(d => [
      d.tipo, d.numero, d.numeroAsiento, d.tercero, d.identificacion, d.ambiente === 1 ? 'Pruebas' : 'Producción',
      d.fecha, d.vencimiento ?? '',
    ].map(textoCsv).concat([d.total, d.aplicado, d.retenido, d.devuelto, d.reembolsado, d.saldo].map(v => v.replace('.', ',')),
      [d.diasVencidos?.toString() ?? '']).join(';'));
    const archivo = new Blob(['\uFEFF', encabezados.join(';'), '\r\n', lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(archivo);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = this.vista + '-' + filtro.corte + '.csv';
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
