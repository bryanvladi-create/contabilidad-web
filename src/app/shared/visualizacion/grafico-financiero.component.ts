import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

export interface FilaGrafico {
  id?: string;
  etiqueta: string;
  detalleEtiqueta?: string;
  valores: readonly (number | null)[];
  importesExactos?: readonly (string | null)[];
  /** Inicio y fin visuales de un escalón, tomados de subtotales oficiales. */
  tramo?: readonly [number, number];
}

type TipoGrafico = 'barras' | 'horizontal' | 'linea' | 'dona' | 'cascada';
const TONOS = ['#087E8B', '#163A5F', '#64748B', '#2563EB', '#15803D', '#A16207'];
const TONOS_BARRAS = ['#087E8B', '#A84738', '#163A5F', '#6D4CA1', '#28694E', '#9A590D'];

function claveImporte(valor: number, exacto?: string | null): string {
  return exacto ?? String(Object.is(valor, -0) ? 0 : valor);
}

@Component({
  selector: 'app-grafico-financiero',
  imports: [DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './grafico-financiero.component.html',
})
export class GraficoFinancieroComponent {
  readonly titulo = input.required<string>();
  readonly descripcion = input('');
  readonly tipo = input<TipoGrafico>('barras');
  readonly filas = input.required<readonly FilaGrafico[]>();
  readonly series = input<readonly string[]>(['Importe']);
  readonly detalle = output<string>();
  readonly totalDona = computed(() => this.filas().reduce((suma, fila) => suma + (fila.valores[0] ?? 0), 0));
  readonly tipoVisible = computed(() => {
    const tipo = this.tipo();
    if (tipo === 'barras' || tipo === 'cascada') return 'horizontal';
    if (tipo === 'dona' && (this.totalDona() <= 0 || this.filas().some((fila) => (fila.valores[0] ?? 0) < 0))) {
      return 'horizontal';
    }
    return tipo;
  });
  private readonly tonosPorImporte = computed(() => {
    const tonos = new Map<string, string>();
    for (const fila of this.filas()) {
      for (const [i, valor] of fila.valores.entries()) {
        if (valor == null || valor === 0) continue;
        const clave = claveImporte(valor, fila.importesExactos?.[i]);
        if (tonos.has(clave)) continue;
        const indice = tonos.size;
        tonos.set(clave, TONOS_BARRAS[indice] ?? `hsl(${(indice * 137.508) % 360} 52% 38%)`);
      }
    }
    return tonos;
  });
  readonly tieneDatos = computed(() => this.filas().some((fila) => fila.valores.some((valor) => valor !== null)));
  readonly dominio = computed(() => {
    const valores = this.filas().flatMap((fila) => fila.tramo ?? fila.valores.filter((valor): valor is number => valor !== null));
    const min = Math.min(0, ...valores);
    const max = Math.max(0, ...valores);
    return { min, max: max === min ? min + 1 : max };
  });
  readonly ancho = computed(() => Math.max(420, this.filas().length * 58 + 28));
  readonly donas = computed(() => {
    const total = this.totalDona();
    let inicio = 0;
    return this.filas().map((fila, i) => {
      const porcentaje = total > 0 ? (fila.valores[0] ?? 0) / total * 100 : 0;
      const tramo = `${this.tono(i)} ${inicio}% ${inicio + porcentaje}%`;
      inicio += porcentaje;
      return { porcentaje, tramo };
    });
  });
  readonly gradiente = computed(() => `conic-gradient(${this.donas().map((fila) => fila.tramo).join(',')})`);
  readonly puntos = computed(() => this.series().map((_, serie) => {
    const segmentos: string[][] = [[]];
    for (const [i, fila] of this.filas().entries()) {
      const valor = fila.valores[serie];
      if (valor == null) {
        if (segmentos.at(-1)?.length) segmentos.push([]);
        continue;
      }
      segmentos.at(-1)?.push(`${this.centro(i)},${this.y(valor)}`);
    }
    return segmentos.filter((segmento) => segmento.length).map((segmento) => segmento.join(' '));
  }));

  tono(i: number): string {
    return TONOS[i % TONOS.length];
  }

  centro(i: number): number {
    return 14 + (i + 0.5) * (this.ancho() - 28) / this.filas().length;
  }

  y(valor: number): number {
    const { min, max } = this.dominio();
    return 150 - (valor - min) / (max - min) * 130;
  }

  colorBarra(valor: number, exacto?: string | null): string | undefined {
    return this.tonosPorImporte().get(claveImporte(valor, exacto));
  }

  tramoHorizontal(valor: number, tramo?: readonly [number, number]): { inicio: number; ancho: number } {
    const [desde, hasta] = tramo ?? [0, valor];
    const a = this.porcentajeHorizontal(desde);
    const b = this.porcentajeHorizontal(hasta);
    return { inicio: Math.min(a, b), ancho: Math.abs(a - b) };
  }

  porcentajeHorizontal(valor: number): number {
    const { min, max } = this.dominio();
    return (valor - min) / (max - min) * 100;
  }
}
