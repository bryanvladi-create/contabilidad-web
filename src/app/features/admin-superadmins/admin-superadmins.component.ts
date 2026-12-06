import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Subject, debounceTime, distinctUntilChanged, switchMap, of } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/auth.service';
import {
  AdminSuperadminsService,
  CandidatoSuperadmin,
  SuperadminItem,
} from './admin-superadmins.service';

@Component({
  selector: 'app-admin-superadmins',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-w-5xl space-y-6">
      <!-- ============================================================
           Header
           ============================================================ -->
      <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div>
          <h1 class="text-xl font-semibold text-slate-900 sm:text-2xl">Superadmins</h1>
          <p class="mt-1 text-sm text-slate-500">
            Usuarios con acceso global a todas las empresas del sistema.
          </p>
        </div>
        <button
          type="button"
          (click)="abrirModalPromover()"
          class="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 sm:w-auto"
        >
          + Promover superadmin
        </button>
      </div>

      @if (mensajeExito()) {
        <p class="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">{{ mensajeExito() }}</p>
      }
      @if (errorGeneral()) {
        <p class="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{{ errorGeneral() }}</p>
      }

      <!-- ============================================================
           Vista desktop: tabla (≥ lg)
           ============================================================ -->
      <div class="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm lg:block">
        @if (cargando()) {
          <p class="p-5 text-sm text-slate-500">Cargando superadmins…</p>
        } @else if (superadmins().length === 0) {
          <p class="p-5 text-sm text-slate-500">No hay superadmins.</p>
        } @else {
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th class="px-4 py-3">Nombre</th>
                <th class="px-4 py-3">Estado</th>
                <th class="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              @for (s of superadmins(); track s.id) {
                <tr class="border-t border-slate-100">
                  <td class="px-4 py-3">
                    <div class="flex items-center gap-2">
                      <span class="font-medium text-slate-800">{{ s.nombreCompleto }}</span>
                      @if (!s.activo) {
                        <span class="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-700">
                          Inactivo
                        </span>
                      }
                    </div>
                    <div class="text-xs text-slate-500">{{ s.email }}</div>
                  </td>
                  <td class="px-4 py-2 text-xs">
                    @if (s.activo) {
                      <span class="inline-block rounded-full bg-green-100 px-2 py-0.5 font-medium text-green-800">Activo</span>
                    } @else {
                      <span class="inline-block rounded-full bg-slate-200 px-2 py-0.5 font-medium text-slate-700">Inactivo</span>
                    }
                  </td>
                  <td class="px-4 py-2 text-right text-xs">
                    <button
                      type="button"
                      (click)="degradar(s)"
                      [disabled]="guardandoId() === s.id"
                      class="rounded-lg border border-red-200 px-3 py-1.5 text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      {{ guardandoId() === s.id ? 'Degradando…' : 'Degradar' }}
                    </button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        }
      </div>

      <!-- ============================================================
           Vista móvil/tablet: cards apiladas (< lg)
           ============================================================ -->
      <div class="space-y-3 lg:hidden">
        @if (cargando()) {
          <p class="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500 shadow-sm">
            Cargando superadmins…
          </p>
        } @else if (superadmins().length === 0) {
          <p class="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500 shadow-sm">
            No hay superadmins.
          </p>
        } @else {
          @for (s of superadmins(); track s.id) {
            <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div class="p-3">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0 flex-1">
                    <p class="text-sm font-medium text-slate-800">{{ s.nombreCompleto }}</p>
                    <p class="mt-0.5 truncate text-xs text-slate-500">{{ s.email }}</p>
                  </div>
                  <div class="shrink-0">
                    @if (s.activo) {
                      <span class="inline-block rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-medium text-green-800">
                        Activo
                      </span>
                    } @else {
                      <span class="inline-block rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                        Inactivo
                      </span>
                    }
                  </div>
                </div>
              </div>

              <div class="border-t border-slate-100 p-3">
                <button
                  type="button"
                  (click)="degradar(s)"
                  [disabled]="guardandoId() === s.id"
                  class="w-full rounded-lg border border-red-200 px-3 py-2 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  {{ guardandoId() === s.id ? 'Degradando…' : 'Degradar' }}
                </button>
              </div>
            </div>
          }
        }
      </div>
    </div>

    <!-- ==================== MODAL: PROMOVER ==================== -->
    @if (modalPromover()) {
      <div class="fixed inset-0 z-50 flex items-stretch justify-center overflow-y-auto bg-slate-900/50 p-0 sm:items-center sm:p-4">
        <div class="min-h-full w-full bg-white p-4 shadow-2xl sm:min-h-0 sm:max-w-md sm:rounded-xl sm:p-6">
          <h2 class="text-lg font-semibold text-slate-900">Promover a Superadmin</h2>
          <p class="mt-1 text-xs text-slate-500">
            El usuario va a tener acceso global a TODAS las empresas del sistema. Esta acción queda
            registrada en la bitácora.
          </p>

          <div class="mt-4 space-y-3">
            <div class="relative">
              <label class="mb-1 block text-xs font-medium text-slate-600">Buscar usuario</label>
              <input
                type="text"
                [ngModel]="textoBusqueda()"
                (ngModelChange)="onBuscar($event)"
                placeholder="Escribí al menos 2 letras…"
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />

              @if (buscando()) {
                <p class="mt-1 text-xs text-slate-500">Buscando…</p>
              } @else if (candidatos().length > 0 && !usuarioSeleccionado()) {
                <ul
                  class="mt-1 max-h-60 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-sm sm:absolute sm:z-10 sm:shadow-lg"
                >
                  @for (c of candidatos(); track c.id) {
                    <li
                      (click)="seleccionarCandidato(c)"
                      class="cursor-pointer px-3 py-2 text-sm hover:bg-slate-50"
                    >
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="font-medium text-slate-800">{{ c.nombreCompleto }}</span>
                        @if (c.esSuperadmin) {
                          <span class="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] uppercase text-indigo-800">
                            Ya es Superadmin
                          </span>
                        }
                      </div>
                      <div class="truncate text-xs text-slate-500">{{ c.email }}</div>
                    </li>
                  }
                </ul>
              } @else if (textoBusqueda().length >= 2 && !buscando() && candidatos().length === 0 && !usuarioSeleccionado()) {
                <p class="mt-1 text-xs text-slate-500">
                  No se encontraron usuarios activos con ese nombre/email.
                </p>
              }
            </div>

            @if (usuarioSeleccionado(); as sel) {
              <div class="rounded-lg border border-green-200 bg-green-50 p-3">
                <p class="text-xs font-medium text-green-800">Seleccionado:</p>
                <p class="text-sm font-medium text-slate-800">{{ sel.nombreCompleto }}</p>
                <p class="break-all text-xs text-slate-600">{{ sel.email }}</p>
                <button
                  type="button"
                  (click)="limpiarSeleccion()"
                  class="mt-1 text-xs text-green-700 underline"
                >
                  Cambiar selección
                </button>
              </div>
            }
          </div>

          @if (errorModal()) {
            <p class="mt-3 text-sm text-red-600">{{ errorModal() }}</p>
          }

          <div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              (click)="cerrarModal()"
              class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 sm:w-auto"
            >
              Cancelar
            </button>
            <button
              type="button"
              (click)="confirmarPromover()"
              [disabled]="!usuarioSeleccionado() || guardandoId() !== null"
              class="w-full rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 sm:w-auto"
            >
              {{ guardandoId() ? 'Promoviendo…' : 'Promover' }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class AdminSuperadminsComponent {
  private readonly api = inject(AdminSuperadminsService);
  private readonly auth = inject(AuthService);

  readonly superadmins = signal<SuperadminItem[]>([]);
  readonly cargando = signal(true);
  readonly errorGeneral = signal<string | null>(null);
  readonly mensajeExito = signal<string | null>(null);
  readonly guardandoId = signal<string | null>(null);

  // Modal de promover
  readonly modalPromover = signal(false);
  readonly errorModal = signal<string | null>(null);
  readonly textoBusqueda = signal('');
  readonly candidatos = signal<CandidatoSuperadmin[]>([]);
  readonly buscando = signal(false);
  readonly usuarioSeleccionado = signal<CandidatoSuperadmin | null>(null);

  private readonly triggerBusqueda = new Subject<string>();

  readonly totalSuperadmins = computed(() => this.superadmins().length);

  constructor() {
    this.cargar();

    this.triggerBusqueda
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        switchMap((q) => {
          if (q.trim().length < 2) {
            this.buscando.set(false);
            return of<CandidatoSuperadmin[]>([]);
          }
          this.buscando.set(true);
          return this.api.buscarUsuarios(q);
        }),
        takeUntilDestroyed(),
      )
      .subscribe({
        next: (res) => {
          this.candidatos.set(res);
          this.buscando.set(false);
        },
        error: () => {
          this.candidatos.set([]);
          this.buscando.set(false);
        },
      });

    this.auth.empresaCambiando$.pipe(takeUntilDestroyed()).subscribe(() => {
      // Aunque no depende de empresa activa, recargamos por las dudas.
      this.cargar();
    });
  }

  private cargar(): void {
    this.cargando.set(true);
    this.errorGeneral.set(null);
    this.api.listar().subscribe({
      next: (superadmins) => {
        this.superadmins.set(superadmins);
        this.cargando.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.errorGeneral.set(this.mensajeDeError(err, 'No se pudieron cargar los superadmins'));
        this.cargando.set(false);
      },
    });
  }

  // ---------------------------------------------------------------------------

  abrirModalPromover(): void {
    this.errorModal.set(null);
    this.mensajeExito.set(null);
    this.textoBusqueda.set('');
    this.candidatos.set([]);
    this.usuarioSeleccionado.set(null);
    this.modalPromover.set(true);
  }

  cerrarModal(): void {
    this.modalPromover.set(false);
    this.errorModal.set(null);
    this.textoBusqueda.set('');
    this.candidatos.set([]);
    this.usuarioSeleccionado.set(null);
  }

  onBuscar(texto: string): void {
    this.textoBusqueda.set(texto);
    this.usuarioSeleccionado.set(null);
    this.triggerBusqueda.next(texto);
  }

  seleccionarCandidato(c: CandidatoSuperadmin): void {
    this.usuarioSeleccionado.set(c);
    this.textoBusqueda.set(`${c.nombreCompleto} · ${c.email}`);
    this.candidatos.set([]);
  }

  limpiarSeleccion(): void {
    this.usuarioSeleccionado.set(null);
    this.textoBusqueda.set('');
    this.candidatos.set([]);
  }

  confirmarPromover(): void {
    const sel = this.usuarioSeleccionado();
    if (!sel) return;

    this.guardandoId.set(sel.id);
    this.errorModal.set(null);

    this.api.promover(sel.id).subscribe({
      next: (res) => {
        this.guardandoId.set(null);
        this.cerrarModal();
        this.mensajeExito.set(res.mensaje);
        this.cargar();
      },
      error: (err: HttpErrorResponse) => {
        this.guardandoId.set(null);
        this.errorModal.set(this.mensajeDeError(err, 'No se pudo promover al usuario'));
      },
    });
  }

  degradar(s: SuperadminItem): void {
    const confirmado = confirm(
      `¿Degradar a ${s.nombreCompleto}? Va a dejar de tener acceso global al sistema.`,
    );
    if (!confirmado) return;

    this.guardandoId.set(s.id);
    this.mensajeExito.set(null);
    this.errorGeneral.set(null);

    this.api.degradar(s.id).subscribe({
      next: (res) => {
        this.guardandoId.set(null);
        this.mensajeExito.set(res.mensaje);
        this.cargar();
      },
      error: (err: HttpErrorResponse) => {
        this.guardandoId.set(null);
        this.errorGeneral.set(this.mensajeDeError(err, 'No se pudo degradar al superadmin'));
      },
    });
  }

  // ---------------------------------------------------------------------------

  private mensajeDeError(err: HttpErrorResponse, porDefecto: string): string {
    if (err.status === 0) return 'Sin conexión con el servidor';
    if (err.status === 403) return 'Solo un Superadmin puede gestionar superadmins';
    const msg = err.error?.message;
    return Array.isArray(msg) ? msg.join(', ') : (msg ?? porDefecto);
  }
}