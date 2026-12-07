import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-reglas-clave',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="mt-1 text-xs text-slate-600">Mínimo 8 caracteres y máximo 72 bytes.</p>
    <p class="mt-1 text-xs text-slate-600">Para una clave más segura, combina mayúsculas, minúsculas y símbolos.</p>
    @if (mensaje(); as texto) {
      <p class="mt-1 text-xs text-red-700" role="status">{{ texto }}</p>
    }
  `,
})
export class ReglasClaveComponent {
  readonly valor = input('');
  readonly mensaje = computed(() => {
    const valor = this.valor();
    if (!valor) return '';
    const faltan = 8 - valor.length;
    if (faltan > 0) return faltan === 1 ? 'Falta 1 carácter.' : `Faltan ${faltan} caracteres.`;
    return new TextEncoder().encode(valor).length > 72 ? 'Reduce la longitud a un máximo de 72 bytes.' : '';
  });
}
