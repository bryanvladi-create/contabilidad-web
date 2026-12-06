import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { ResponsablesEmpresaService } from './responsables-empresa.service';

const NOMBRE_MAX = 200;

@Component({
  selector: 'app-responsables-empresa',
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-w-2xl space-y-6">
      <div>
        <h1 class="text-xl font-semibold text-slate-900 sm:text-2xl">Responsables de informes</h1>
        <p class="mt-1 text-sm text-slate-500">
          Nombre completo del Contador General y del Representante Legal de la empresa. Se imprimen bajo sus
          cargos en los informes. Registrarlos no implica que hayan revisado, firmado ni aprobado un documento.
        </p>
      </div>

      <section class="rounded-xl border border-slate-200 bg-white shadow-sm">
        <form [formGroup]="form" (ngSubmit)="guardar()" class="space-y-4 p-4 sm:p-5">
          <div>
            <label for="contadorNombre" class="mb-1 block text-xs font-medium text-slate-600">Contador General</label>
            <input id="contadorNombre" type="text" formControlName="contadorNombre" maxlength="200"
              autocomplete="off" placeholder="No registrado"
              class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            @if (form.controls.contadorNombre.errors?.['maxlength']) {
              <p class="mt-1 text-xs text-red-600">Máximo 200 caracteres.</p>
            }
          </div>
          <div>
            <label for="representanteLegalNombre" class="mb-1 block text-xs font-medium text-slate-600">Representante Legal</label>
            <input id="representanteLegalNombre" type="text" formControlName="representanteLegalNombre" maxlength="200"
              autocomplete="off" placeholder="No registrado"
              class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            @if (form.controls.representanteLegalNombre.errors?.['maxlength']) {
              <p class="mt-1 text-xs text-red-600">Máximo 200 caracteres.</p>
            }
          </div>
          <p class="text-xs text-slate-500">Deja un campo vacío para que el informe muestre «No registrado».</p>
          <div class="flex flex-wrap items-center gap-3">
            <button type="submit" [disabled]="form.invalid || guardando() || cargando()"
              class="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
              {{ guardando() ? 'Guardando…' : 'Guardar' }}
            </button>
            @if (mensajeOk()) { <span class="text-sm text-emerald-600">{{ mensajeOk() }}</span> }
            @if (errorMsg()) { <span class="text-sm text-red-600">{{ errorMsg() }}</span> }
          </div>
        </form>
      </section>
    </div>
  `,
})
export class ResponsablesEmpresaComponent implements OnInit {
  private readonly api = inject(ResponsablesEmpresaService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly errorMsg = signal<string | null>(null);
  readonly mensajeOk = signal<string | null>(null);

  readonly form = this.fb.group({
    contadorNombre: ['', [Validators.maxLength(NOMBRE_MAX)]],
    representanteLegalNombre: ['', [Validators.maxLength(NOMBRE_MAX)]],
  });

  ngOnInit(): void {
    const empresaId = this.auth.usuario()?.empresaId;
    if (!empresaId) { this.cargando.set(false); return; }
    this.api.obtener(empresaId).subscribe({
      next: (r) => {
        this.form.setValue({ contadorNombre: r.contadorNombre ?? '', representanteLegalNombre: r.representanteLegalNombre ?? '' });
        this.cargando.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.errorMsg.set(this.mensajeDeError(err, 'No se pudieron cargar los responsables'));
        this.cargando.set(false);
      },
    });
  }

  guardar(): void {
    const empresaId = this.auth.usuario()?.empresaId;
    if (!empresaId || this.form.invalid) return;
    const normalizar = (v: string) => v.replace(/\s+/g, ' ').trim() || null;
    const v = this.form.getRawValue();
    this.guardando.set(true);
    this.errorMsg.set(null);
    this.mensajeOk.set(null);
    this.api.actualizar(empresaId, {
      contadorNombre: normalizar(v.contadorNombre),
      representanteLegalNombre: normalizar(v.representanteLegalNombre),
    }).subscribe({
      next: (r) => {
        this.form.setValue({ contadorNombre: r.contadorNombre ?? '', representanteLegalNombre: r.representanteLegalNombre ?? '' });
        this.guardando.set(false);
        this.mensajeOk.set('Responsables guardados');
      },
      error: (err: HttpErrorResponse) => {
        this.guardando.set(false);
        this.errorMsg.set(this.mensajeDeError(err, 'No se pudieron guardar los responsables'));
      },
    });
  }

  private mensajeDeError(err: HttpErrorResponse, porDefecto: string): string {
    if (err.status === 0) return 'Sin conexión con el servidor';
    if (err.status === 403) return 'Solo el administrador de la empresa puede gestionar estos datos';
    const msg = err.error?.message;
    return Array.isArray(msg) ? msg.join(', ') : (msg ?? porDefecto);
  }
}
