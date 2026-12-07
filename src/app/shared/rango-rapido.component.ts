import { ChangeDetectionStrategy, Component, output } from '@angular/core';

export interface RangoFechas { desde: string; hasta: string; }

function fechaLocal(fecha: Date): string {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  return `${fecha.getFullYear()}-${mes}-${dia}`;
}

export function esFechaIso(valor: string | null): valor is string {
  if (!valor || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(valor + 'T00:00:00Z');
  return Number.isFinite(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
}

@Component({
  selector: 'app-rango-rapido',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-wrap gap-2" role="group" aria-label="Rangos rápidos">
      @for (opcion of opciones; track opcion.id) {
        <button type="button" (click)="elegir(opcion.id)"
          class="rounded-full border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-sky-50">
          {{ opcion.etiqueta }}
        </button>
      }
    </div>
  `,
})
export class RangoRapidoComponent {
  readonly seleccionado = output<RangoFechas>();
  readonly opciones = [
    { id: 'mes', etiqueta: 'Este mes' },
    { id: 'anterior', etiqueta: 'Mes anterior' },
    { id: 'anio', etiqueta: 'Este año' },
  ] as const;

  elegir(id: typeof this.opciones[number]['id']): void {
    const hoy = new Date();
    const anio = hoy.getFullYear();
    const mes = hoy.getMonth();
    const desde = new Date(anio, id === 'anio' ? 0 : id === 'anterior' ? mes - 1 : mes, 1);
    const hasta = id === 'anterior' ? new Date(anio, mes, 0) : hoy;
    this.seleccionado.emit({ desde: fechaLocal(desde), hasta: fechaLocal(hasta) });
  }
}
