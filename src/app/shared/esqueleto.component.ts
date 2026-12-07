import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-esqueleto',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div role="status" class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <span class="sr-only">{{ texto() }}</span>
      <div aria-hidden="true" class="space-y-4 motion-safe:animate-pulse">
        <div class="h-4 w-40 max-w-full rounded bg-slate-200"></div>
        @for (ancho of anchos; track ancho) {
          <div class="grid grid-cols-[2fr_1fr_1fr] gap-4">
            <div class="h-3 rounded bg-slate-100" [style.width.%]="ancho"></div>
            <div class="h-3 rounded bg-slate-100"></div>
            <div class="h-3 w-2/3 justify-self-end rounded bg-slate-100"></div>
          </div>
        }
      </div>
    </div>
  `,
})
export class EsqueletoComponent {
  readonly texto = input('Cargando…');
  readonly anchos = [85, 65, 95];
}
