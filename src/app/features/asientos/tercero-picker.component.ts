import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

export type TerceroTipo = 'CLIENTE' | 'PROVEEDOR';

/** Opción unificada de tercero (cliente o proveedor) para el picker. */
export interface TerceroOpcion {
  id: string;
  tipo: TerceroTipo;
  tipoIdentificacion: string;
  identificacion: string;
  razonSocial: string;
}

export interface TerceroSeleccion {
  id: string;
  tipo: TerceroTipo;
}

/**
 * Autocomplete/combobox unificado para elegir UN tercero (cliente o proveedor)
 * entre una lista ya filtrada por el padre (solo activos).
 *
 * - Regla XOR: el padre decide qué hacer con la selección; el picker sólo emite
 *   { id, tipo } o null.
 * - Cierre por click-fuera o tecla Escape.
 */
@Component({
  selector: 'app-tercero-picker',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative">
      @if (abierto()) {
        <input
          type="text"
          [ngModel]="busqueda()"
          (ngModelChange)="busqueda.set($event)"
          (keydown)="onKey($event)"
          [placeholder]="placeholder()"
          class="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm sm:py-1.5" />
      } @else {
        <button
          type="button"
          (click)="abrir()"
          class="w-full truncate rounded-lg border border-slate-300 px-2 py-2 text-left text-sm hover:bg-slate-50 sm:py-1.5"
          [class.text-slate-400]="!etiquetaActual()"
          [class.text-slate-700]="!!etiquetaActual()"
          [title]="etiquetaActual() || placeholder()">
          {{ etiquetaActual() || placeholder() }}
        </button>
      }

      @if (abierto()) {
        <div
          class="absolute z-40 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
          <button
            type="button"
            (click)="seleccionar(null)"
            class="block w-full px-3 py-2 text-left text-xs italic text-slate-500 hover:bg-slate-50">
            — Sin tercero —
          </button>

          @if (filtrados().length === 0) {
            <p class="px-3 py-2 text-xs text-slate-400">Sin resultados.</p>
          } @else {
            @for (t of filtrados(); track t.tipo + ':' + t.id) {
              <button
                type="button"
                (click)="seleccionar(t)"
                class="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50">
                <span
                  class="mr-2 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase"
                  [class.bg-sky-100]="t.tipo === 'CLIENTE'"
                  [class.text-sky-800]="t.tipo === 'CLIENTE'"
                  [class.bg-amber-100]="t.tipo === 'PROVEEDOR'"
                  [class.text-amber-800]="t.tipo === 'PROVEEDOR'">
                  {{ t.tipo === 'CLIENTE' ? 'CLI' : 'PROV' }}
                </span>
                <span class="text-slate-800">{{ t.razonSocial }}</span>
                <span class="ml-1 text-xs text-slate-500">{{ t.identificacion }}</span>
              </button>
            }
          }
        </div>
      }
    </div>
  `,
})
export class TerceroPickerComponent {
  readonly terceros = input<TerceroOpcion[]>([]);
  readonly seleccionadoId = input<string | null>(null);
  readonly placeholder = input<string>('— Sin tercero —');
  readonly seleccionChange = output<TerceroSeleccion | null>();

  private readonly host = inject(ElementRef<HTMLElement>);

  readonly abierto = signal(false);
  readonly busqueda = signal('');

  readonly etiquetaActual = computed(() => {
    const id = this.seleccionadoId();
    if (!id) return '';
    const t = this.terceros().find((x) => x.id === id);
    if (!t) return '';
    return `${t.razonSocial} — ${t.identificacion}`;
  });

  readonly filtrados = computed(() => {
    const q = this.busqueda().trim().toLowerCase();
    const lista = this.terceros();
    if (!q) return lista;
    return lista.filter(
      (t) =>
        t.razonSocial.toLowerCase().includes(q) ||
        t.identificacion.toLowerCase().includes(q),
    );
  });

  abrir(): void {
    this.abierto.set(true);
    this.busqueda.set('');
  }

  cerrar(): void {
    this.abierto.set(false);
    this.busqueda.set('');
  }

  seleccionar(t: TerceroOpcion | null): void {
    this.seleccionChange.emit(t ? { id: t.id, tipo: t.tipo } : null);
    this.cerrar();
  }

  onKey(ev: KeyboardEvent): void {
    if (ev.key === 'Escape') {
      ev.stopPropagation();
      this.cerrar();
    }
  }

  @HostListener('document:click', ['$event'])
  onClickFuera(ev: MouseEvent): void {
    if (!this.abierto()) return;
    const target = ev.target as Node | null;
    if (target && !this.host.nativeElement.contains(target)) {
      this.cerrar();
    }
  }
}