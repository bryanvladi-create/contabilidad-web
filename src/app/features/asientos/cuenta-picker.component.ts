import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

interface CuentaOpcion { id: string; codigo: string; nombre: string; }

function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

@Component({
  selector: 'app-cuenta-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative" (focusout)="alSalir($event)" (keydown.escape)="cerrar($event, boton)">
      <button #boton type="button" [attr.aria-label]="etiqueta() + ': ' + textoSeleccion()"
        [attr.aria-expanded]="abierto()" (click)="alternar(buscador)"
        class="flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-2 py-2 text-left text-sm sm:py-1.5">
        <span class="truncate">{{ textoSeleccion() }}</span><span aria-hidden="true">⌄</span>
      </button>
      <div [hidden]="!abierto()" class="absolute inset-x-0 z-30 mt-1 rounded-lg border border-slate-200 bg-white p-2 shadow-lg"
        [class.hidden]="!abierto()">
        <input #buscador type="search" [attr.aria-label]="'Buscar ' + etiqueta().toLowerCase()"
          placeholder="Código o nombre" autocomplete="off" [value]="consulta()"
          (input)="consulta.set(buscador.value)" (keydown.enter)="elegirPrimera($event, boton)"
          class="w-full rounded border border-slate-300 px-2 py-2 text-sm" />
        @if (abierto()) {
          <div class="mt-1 max-h-48 overflow-y-auto">
            @if (coincidencias().length) {
              @for (cuenta of coincidencias(); track cuenta.id; let i = $index) {
                @if (i === 0 && sugeridasVisibles()) {
                  <p class="px-2 py-1 text-xs font-semibold text-slate-600">Cuentas sugeridas</p>
                }
                @if (i === sugeridasVisibles() && sugeridasVisibles()) {
                  <p class="px-2 py-1 text-xs font-semibold text-slate-600">Otras cuentas</p>
                }
                <button type="button" [attr.data-cuenta]="cuenta.id"
                  (click)="elegir(cuenta.id, boton)" class="block w-full rounded px-2 py-2 text-left text-sm hover:bg-sky-50">
                  {{ cuenta.codigo }} · {{ cuenta.nombre }}
                </button>
              }
            } @else {
              <p class="px-2 py-2 text-sm text-slate-500">Sin cuentas que coincidan.</p>
            }
          </div>
        }
      </div>
    </div>
  `,
})
export class CuentaPickerComponent {
  readonly valor = input('');
  readonly etiqueta = input.required<string>();
  readonly sugeridas = input<readonly CuentaOpcion[]>([]);
  readonly otras = input.required<readonly CuentaOpcion[]>();
  readonly cambio = output<string>();
  readonly abierto = signal(false);
  readonly consulta = signal('');
  private readonly cuentaActual = computed(() => this.sugeridas().find((cuenta) => cuenta.id === this.valor())
    ?? this.otras().find((cuenta) => cuenta.id === this.valor()));
  readonly textoSeleccion = computed(() => {
    const cuenta = this.cuentaActual();
    return cuenta ? `${cuenta.codigo} · ${cuenta.nombre}` : this.valor() ? 'Cuenta registrada' : 'Buscar cuenta';
  });
  private readonly busqueda = computed(() => normalizar(this.consulta()));
  private readonly sugeridasFiltradas = computed(() => this.filtrar(this.sugeridas()));
  private readonly otrasFiltradas = computed(() => this.filtrar(this.otras()));
  readonly sugeridasVisibles = computed(() => this.sugeridasFiltradas().length);
  readonly coincidencias = computed(() => [...this.sugeridasFiltradas(), ...this.otrasFiltradas()]);

  private filtrar(cuentas: readonly CuentaOpcion[]): CuentaOpcion[] {
    const consulta = this.busqueda();
    return cuentas.filter((cuenta) => normalizar(`${cuenta.codigo} ${cuenta.nombre}`).includes(consulta));
  }

  alternar(buscador: HTMLInputElement): void {
    this.abierto.update((abierto) => !abierto);
    this.consulta.set('');
    if (this.abierto()) requestAnimationFrame(() => buscador.focus());
  }

  elegirPrimera(evento: Event, boton: HTMLButtonElement): void {
    evento.preventDefault();
    evento.stopPropagation();
    const primera = this.coincidencias()[0];
    if (primera) this.elegir(primera.id, boton);
  }

  elegir(id: string, boton: HTMLButtonElement): void {
    this.cambio.emit(id);
    this.abierto.set(false);
    boton.focus();
  }

  cerrar(evento: Event, boton: HTMLButtonElement): void {
    if (!this.abierto()) return;
    evento.stopPropagation();
    this.abierto.set(false);
    boton.focus();
  }

  alSalir(evento: FocusEvent): void {
    const contenedor = evento.currentTarget as HTMLElement;
    if (!contenedor.contains(evento.relatedTarget as Node | null)) this.abierto.set(false);
  }
}
