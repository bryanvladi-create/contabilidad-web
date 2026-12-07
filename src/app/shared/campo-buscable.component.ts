import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, output, signal } from '@angular/core';

function clave(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

@Component({
  selector: 'app-campo-buscable',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative" (focusout)="salir($event)" (keydown.escape)="cerrar($event, activador)">
      <button #activador type="button" [id]="campo()" [disabled]="deshabilitado()"
        [attr.aria-expanded]="abierto()" [attr.aria-controls]="abierto() ? campo() + '-opciones' : null"
        [attr.aria-invalid]="invalido() || null" (click)="alternar()"
        class="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm disabled:bg-slate-50 disabled:text-slate-500">
        <span>{{ valor() || (deshabilitado() ? 'Selecciona primero la provincia' : 'Selecciona ' + etiqueta().toLowerCase()) }}</span>
        <span aria-hidden="true">⌄</span>
      </button>
      @if (abierto()) {
        <div [id]="campo() + '-opciones'" class="absolute inset-x-0 top-full z-20 mt-1 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
          <input type="search" [attr.aria-label]="'Buscar ' + etiqueta().toLowerCase()" placeholder="Buscar…"
            autocomplete="off" [value]="busqueda()" [attr.maxlength]="libre() ? 100 : null"
            (input)="busqueda.set($any($event.target).value)" (keydown.enter)="elegirPrimera($event, activador)"
            class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <ul class="mt-1 max-h-48 overflow-auto">
            @for (opcion of filtradas(); track opcion) {
              <li><button type="button" (click)="elegir(opcion, activador)"
                class="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-sky-50">
                {{ opcion }} @if (opcion === valor()) { <span class="sr-only">(seleccionada)</span> }
              </button></li>
            } @empty {
              <li class="px-3 py-2 text-sm text-slate-500">Sin coincidencias</li>
            }
            @if (opcionPersonalizada(); as opcion) {
              <li><button type="button" (click)="elegir(opcion, activador)"
                class="w-full break-all rounded-lg px-3 py-2 text-left text-sm text-sky-800 hover:bg-sky-50">
                Usar «{{ opcion }}»
              </button></li>
            }
          </ul>
        </div>
      }
    </div>
  `,
})
export class CampoBuscableComponent {
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly campo = input.required<string>();
  readonly etiqueta = input.required<string>();
  readonly valor = input('');
  readonly opciones = input.required<readonly string[]>();
  readonly libre = input(false);
  readonly deshabilitado = input(false);
  readonly invalido = input(false);
  readonly seleccionado = output<string>();
  readonly tocado = output<void>();

  readonly abierto = signal(false);
  readonly busqueda = signal('');
  readonly filtradas = computed(() => this.opciones().filter((opcion) => clave(opcion).includes(clave(this.busqueda()))));
  readonly opcionPersonalizada = computed(() => {
    const valor = this.busqueda().trim();
    return this.libre() && valor && !this.opciones().some((opcion) => clave(opcion) === clave(valor)) ? valor : '';
  });

  alternar(): void {
    if (this.abierto()) {
      this.abierto.set(false);
      return;
    }
    this.busqueda.set('');
    this.abierto.set(true);
    // El buscador pertenece al bloque que Angular renderiza al abrir.
    requestAnimationFrame(() => this.elemento.nativeElement.querySelector('input')?.focus());
  }

  elegirPrimera(evento: Event, activador: HTMLButtonElement): void {
    evento.preventDefault();
    const exacta = this.filtradas().find((opcion) => clave(opcion) === clave(this.busqueda()));
    const opcion = exacta || this.opcionPersonalizada() || this.filtradas()[0];
    if (opcion) this.elegir(opcion, activador);
  }

  elegir(opcion: string, activador: HTMLButtonElement): void {
    this.seleccionado.emit(opcion);
    this.tocado.emit();
    this.abierto.set(false);
    activador.focus();
  }

  salir(evento: FocusEvent): void {
    if (this.elemento.nativeElement.contains(evento.relatedTarget as Node | null)) return;
    this.abierto.set(false);
    this.tocado.emit();
  }

  cerrar(evento: Event, activador: HTMLButtonElement): void {
    if (!this.abierto()) return;
    evento.stopPropagation();
    this.abierto.set(false);
    activador.focus();
  }
}
