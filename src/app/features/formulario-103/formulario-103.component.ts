import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, Observable } from 'rxjs';
import { API_URL } from '../../core/api.config';
import { AuthService } from '../../core/auth.service';
import { RelojService } from '../../core/reloj.service';
import { puedeAccederPorRol } from '../../core/rol.guard';

interface Linea103 {
  id: string;
  documento: string;
  fechaEmision: string;
  codigo: string;
  base: string | null;
  valor: string | null;
  motivo?: string;
  asiento?: { numero: string; fecha: string };
}

interface BorradorLista {
  id: string;
  revision: number;
  periodo: string;
  ambiente: number;
  tipo: string;
  actualizadoEn: string;
  formaPago: string;
  banco: string;
  totalEstimado: string;
}

type Fila103 = ['local' | 'exterior' | 'pago', string, string | null, string | null, string | null, boolean];

interface Detalle103 {
  id?: string;
  revision?: number;
  empresa: { razonSocial: string; ruc: string };
  periodo: string;
  ambiente: string;
  tipo: string;
  referencia: string;
  plantilla: string;
  estructura: Fila103[];
  formulas: [string, string[], string[]?][];
  calculados: string[];
  importes: Record<string, string>;
  ajustes: Record<string, string>;
  valores: Record<string, string>;
  formaPago: string;
  banco: string;
  nota: string;
  fuentes: { casillero: string; lineas: Linea103[] }[];
  pendientes: Linea103[];
}

const MONTO = /^\d{1,12}(?:\.\d{1,2})?$/;

@Component({
  selector: 'app-formulario-103',
  imports: [DatePipe, FormsModule, NgTemplateOutlet, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './formulario-103.component.html',
})
export class Formulario103Component {
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);
  private readonly url = API_URL + '/reportes/formulario-103';
  private readonly formatoEntero = new Intl.NumberFormat('es-EC', { useGrouping: true });
  readonly fuente = 'https://www.sri.gob.ec/web/intersri/formularios-e-instructivos';
  readonly puedeEditar = computed(() => puedeAccederPorRol(this.auth.usuario(), ['CONTADOR'], false, true, this.reloj.ahora()));
  readonly lista = signal<BorradorLista[]>([]);
  readonly detalle = signal<Detalle103 | null>(null);
  readonly vista = signal<'lista' | 'generar' | 'detalle'>('lista');
  readonly editando = signal(false);
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly aviso = signal('');
  readonly ajustes = signal<Record<string, string>>({});
  readonly filtro = signal('');
  readonly filtroTipo = signal('');
  readonly listaFiltrada = computed(() => {
    const filtro = this.filtro().trim().toLowerCase();
    return this.lista().filter(item =>
      (!this.filtroTipo() || item.tipo === this.filtroTipo()) &&
      (!filtro || [item.periodo, item.formaPago, item.banco, item.ambiente === 1 ? 'Pruebas' : 'Producción']
        .some(texto => texto.toLowerCase().includes(filtro))));
  });
  readonly secciones = [
    { clave: 'local', titulo: 'Pagos a residentes y establecimientos permanentes' },
    { clave: 'exterior', titulo: 'Pagos a no residentes' },
    { clave: 'pago', titulo: 'Liquidación y valores a pagar' },
  ] as const;
  readonly filasPorSeccion = computed(() => {
    const filas = this.detalle()?.estructura ?? [];
    const grupos: Record<Fila103[0], Fila103[]> = { local: [], exterior: [], pago: [] };
    // En las plantillas vigentes, el subtotal 498 cierra las operaciones del exterior.
    const subtotalExterior = filas.findIndex(([seccion, , , , retenido]) =>
      seccion === 'exterior' && retenido === '498');
    filas.forEach((fila, indice) => {
      const seccion = fila[0];
      const liquidacion = seccion === 'exterior' && subtotalExterior >= 0 && indice > subtotalExterior;
      grupos[liquidacion ? 'pago' : seccion].push(fila);
    });
    return grupos;
  });
  readonly meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio',
    'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  readonly valores = computed(() => {
    const detalle = this.detalle();
    if (!detalle) return {};
    const monto = (valor: string) => {
      const [entero, decimales = ''] = valor.split('.');
      return BigInt(entero) * 100n + BigInt(decimales.padEnd(2, '0'));
    };
    const valores = { ...detalle.importes };
    for (const [codigo, importe] of Object.entries(this.ajustes())) {
      if (MONTO.test(importe)) valores[codigo] = importe;
    }
    const suma = (ids: string[]) => ids.reduce((total, id) => total + monto(valores[id] ?? '0'), 0n);
    for (const [destino, positivos, negativos = []] of detalle.formulas) {
      const total = suma(positivos) - suma(negativos);
      const neto = total > 0n ? total : 0n;
      valores[destino] = String(neto / 100n) + '.' + (neto % 100n).toString().padStart(2, '0');
    }
    return valores;
  });
  periodicidad = 'mensual';
  anio = 2026;
  mes = '12';
  semestre = 'S2';
  ambiente = '2';
  tipo = 'ORIGINAL';
  referencia = '';
  formaPago = '';
  banco = '';
  nota = '';

  constructor() {
    this.actualizarLista();
  }

  actualizarLista(): void {
    this.peticion(this.http.get<BorradorLista[]>(this.url + '/borradores'), items => this.lista.set(items));
  }

  abrirGenerador(): void {
    this.error.set('');
    this.aviso.set('');
    this.vista.set('generar');
  }

  generar(): void {
    const periodo = this.anio + '-' + (this.periodicidad === 'mensual' ? this.mes : this.semestre);
    const datos = { periodo, ambiente: this.ambiente, tipo: this.tipo,
      referencia: this.tipo === 'SUSTITUTIVA' ? this.referencia.trim() : '' };
    this.peticion(this.http.post<Detalle103>(this.url + '/generar', datos), detalle => this.mostrar(detalle, this.puedeEditar()));
  }

  abrir(id: string, editar: boolean): void {
    this.aviso.set('');
    this.peticion(this.http.get<Detalle103>(this.url + '/borradores/' + id),
      detalle => this.mostrar(detalle, editar && this.puedeEditar()));
  }

  volver(): void {
    this.aviso.set('');
    this.detalle.set(null);
    this.vista.set('lista');
    this.actualizarLista();
  }

  cambiar(codigo: string, valor: string): void {
    this.ajustes.update(anterior => {
      const nuevo = { ...anterior };
      if (valor.trim()) nuevo[codigo] = valor.trim().replace(',', '.');
      else delete nuevo[codigo];
      return nuevo;
    });
  }

  guardar(): void {
    const detalle = this.detalle();
    if (!detalle || !this.puedeEditar() || !this.editando()) return;
    const ajustes = this.ajustes();
    if (Object.values(ajustes).some(valor => !MONTO.test(valor))) {
      this.error.set('Revisa los valores ingresados. Usa hasta dos decimales.');
      return;
    }
    if (Object.keys(ajustes).length && !this.nota.trim()) {
      this.error.set('Escribe el motivo de los ajustes manuales.');
      return;
    }
    const edicion = { ajustes, formaPago: this.formaPago, banco: this.banco, nota: this.nota };
    const borradores = this.url + '/borradores';
    const consulta = detalle.id
      ? this.http.patch<Detalle103>(borradores + '/' + detalle.id, { ...edicion, revision: detalle.revision })
      : this.http.post<Detalle103>(borradores, { ...edicion, periodo: detalle.periodo, tipo: detalle.tipo,
          ambiente: detalle.ambiente, referencia: detalle.referencia });
    this.peticion(consulta, guardado => {
      this.mostrar(guardado, false);
      this.aviso.set('Borrador guardado.');
    });
  }

  archivar(item: BorradorLista): void {
    if (this.ocupado() || !this.puedeEditar() || !confirm('¿Quitar de la lista el borrador del período ' + item.periodo + '?')) return;
    this.peticion(this.http.patch(this.url + '/borradores/' + item.id + '/archivar', {}), () => {
      this.lista.update(lista => lista.filter(incluido => incluido.id !== item.id));
      this.aviso.set('Borrador archivado.');
    });
  }

  exportar(id: string, periodo: string, formato: 'pdf' | 'xlsx'): void {
    this.peticion(this.http.get(this.url + '/borradores/' + id + '/exportar/' + formato, { responseType: 'blob' }), archivo => {
      const enlace = document.createElement('a');
      const url = URL.createObjectURL(archivo);
      enlace.href = url;
      enlace.download = 'formulario-103-' + periodo + '.' + formato;
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    });
  }

  importe(valor: string | null): string {
    if (valor === null) return '—';
    const [entero, decimales = ''] = valor.split('.');
    return this.formatoEntero.format(BigInt(entero)) + ',' + decimales.padEnd(2, '0');
  }

  private mostrar(datos: Detalle103, editar: boolean): void {
    this.detalle.set(datos);
    this.ajustes.set(datos.ajustes);
    this.formaPago = datos.formaPago;
    this.banco = datos.banco;
    this.nota = datos.nota;
    this.editando.set(editar);
    this.vista.set('detalle');
  }

  private peticion<T>(consulta: Observable<T>, exito: (resultado: T) => void): void {
    if (this.ocupado()) return;
    this.error.set('');
    this.ocupado.set(true);
    consulta.pipe(takeUntilDestroyed(this.destroy), finalize(() => this.ocupado.set(false))).subscribe({
      next: exito,
      error: (error: HttpErrorResponse) => {
        const mensaje = error.error?.message;
        this.error.set(typeof mensaje === 'string' ? mensaje : 'No se pudo completar la operación del Formulario 103.');
      },
    });
  }
}
