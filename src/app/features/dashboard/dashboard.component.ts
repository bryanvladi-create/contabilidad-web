import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { Empresa, EmpresaService } from './empresa.service';

@Component({
  selector: 'app-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-w-5xl">
      <h1 class="text-xl font-semibold text-slate-900 sm:text-2xl">
        Hola, <span class="break-words">{{ auth.usuario()?.nombreCompleto }}</span>
      </h1>
      <p class="mt-1 text-sm text-slate-500">Resumen de tu empresa</p>

      @if (empresa(); as e) {
        <div class="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <p class="text-xs uppercase tracking-wide text-slate-500">Razón social</p>
            <p class="mt-2 break-words font-medium text-slate-900">{{ e.razonSocial }}</p>
          </div>
          <div class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <p class="text-xs uppercase tracking-wide text-slate-500">RUC</p>
            <p class="mt-2 font-medium text-slate-900">{{ e.ruc }}</p>
          </div>
        </div>
      } @else if (error()) {
        <div class="mt-6 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{{ error() }}</div>
      } @else {
        <p class="mt-6 text-sm text-slate-500">Cargando…</p>
      }
    </div>
  `,
})
export class DashboardComponent {
  readonly auth = inject(AuthService);
  private readonly empresaService = inject(EmpresaService);

  readonly empresa = signal<Empresa | null>(null);
  readonly error = signal<string | null>(null);

  constructor() {
    this.empresaService.obtenerMia().subscribe({
      next: (empresa) => this.empresa.set(empresa),
      error: () => this.error.set('No se pudo cargar la información de la empresa.'),
    });
  }
}