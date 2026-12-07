import { ChangeDetectionStrategy, Component, ElementRef, output, signal, viewChild } from '@angular/core';

interface CambioContacto {
  etiqueta: string;
  anterior: string;
  nuevo: string;
}

export function cambiosDeContacto(
  anterior: { telefono?: string | null; email?: string | null },
  nuevo: { telefono?: string | null; email?: string | null },
): CambioContacto[] {
  return [
    { etiqueta: 'Teléfono', anterior: anterior.telefono?.trim() ?? '', nuevo: nuevo.telefono?.trim() ?? '' },
    { etiqueta: 'Correo de contacto', anterior: anterior.email?.trim() ?? '', nuevo: nuevo.email?.trim() ?? '' },
  ].filter((cambio) => cambio.anterior !== cambio.nuevo);
}

@Component({
  selector: 'app-confirmar-contacto',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dialogo aria-labelledby="titulo-confirmar-contacto" aria-describedby="detalle-confirmar-contacto"
      class="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-xl backdrop:bg-slate-950/50">
      <h2 id="titulo-confirmar-contacto" class="text-lg font-semibold text-slate-900">¿Guardar los cambios de contacto?</h2>
      <ul id="detalle-confirmar-contacto" class="mt-3 divide-y divide-slate-100 rounded-lg bg-slate-50 px-3 text-sm text-slate-700">
        @for (cambio of cambios(); track cambio.etiqueta) {
          <li class="break-words py-2">
            <strong>{{ cambio.etiqueta }}</strong>
            @if (!cambio.anterior) {
              <p>Agregar «{{ cambio.nuevo }}»</p>
            } @else if (!cambio.nuevo) {
              <p>Eliminar «{{ cambio.anterior }}»</p>
            } @else {
              <p>Reemplazar «{{ cambio.anterior }}» por «{{ cambio.nuevo }}»</p>
            }
          </li>
        }
      </ul>
      <div class="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" autofocus (click)="dialogo.close()"
          class="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700">Volver a editar</button>
        <button type="button" (click)="dialogo.close(); aceptado.emit()"
          class="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white">Confirmar y guardar</button>
      </div>
    </dialog>
  `,
})
export class ConfirmarContactoComponent {
  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');
  readonly cambios = signal<CambioContacto[]>([]);
  readonly aceptado = output<void>();

  mostrar(cambios: CambioContacto[]): void {
    this.cambios.set(cambios);
    this.dialogo().nativeElement.showModal();
  }
}
