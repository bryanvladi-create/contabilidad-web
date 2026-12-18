import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { AdminEmpresasService, EmpresaAdmin } from './admin-empresas.service';

@Component({
  selector: 'app-admin-empresas',
  imports: [FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-w-7xl space-y-6">
      <!-- ============================================================
           Header
           ============================================================ -->
      <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            Empresas
          </h1>
          <p class="mt-1 text-sm text-slate-500">
            Busca, abre o edita las empresas registradas.
          </p>
        </div>
        <a
          routerLink="/empresas/nueva"
          class="w-full rounded-lg bg-[#163a5f] px-4 py-2 text-center text-sm font-semibold text-white hover:bg-[#1d4c75] sm:w-auto"
        >
          + Nueva empresa
        </a>
      </div>

      @if (error()) {
        <p class="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{{ error() }}</p>
      }
      @if (mensajeExito()) {
        <p class="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">{{ mensajeExito() }}</p>
      }

      <!-- ============================================================
           Filtros
           ============================================================ -->
      <div
        class="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 md:grid-cols-3"
      >
        <div class="sm:col-span-2">
          <label for="buscar-empresa" class="mb-1 block text-xs font-medium text-slate-600">Buscar empresa</label>
          <input
            type="search" id="buscar-empresa"
            [ngModel]="filtroTexto()"
            (ngModelChange)="filtroTexto.set($event)"
            placeholder="RUC, razón social o nombre comercial"
            class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div class="sm:col-span-2 md:col-span-1">
          <label for="estado-empresa" class="mb-1 block text-xs font-medium text-slate-600">Estado</label>
          <select id="estado-empresa"
            [ngModel]="filtroActivo()"
            (ngModelChange)="filtroActivo.set($event)"
            class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Todas</option>
            <option value="true">Activas</option>
            <option value="false">Inactivas</option>
          </select>
        </div>
      </div>

      @if (!cargando() && empresas().length) {
        <p class="text-sm text-slate-600" aria-live="polite">
          {{ empresasFiltradas().length }} de {{ empresas().length }} empresas
        </p>
      }

      <!-- ============================================================
           Vista desktop: tabla (≥ lg)
           ============================================================ -->
      <div
        class="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm lg:block"
      >
        @if (cargando()) {
          <p class="p-5 text-sm text-slate-500">Cargando empresas…</p>
        } @else if (empresasFiltradas().length === 0) {
          <p class="p-5 text-sm text-slate-500">
            {{
              empresas().length === 0
                ? 'Todavía no hay empresas registradas.'
                : 'Ninguna coincide con los filtros.'
            }}
          </p>
        } @else {
          <table class="w-full text-left text-sm">
            <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th class="px-4 py-3" [attr.aria-sort]="ariaOrden('razonSocial')">
                  <button type="button" (click)="ordenar('razonSocial')" class="hover:underline">
                    Razón social <span aria-hidden="true">{{ indicadorOrden('razonSocial') }}</span>
                  </button>
                </th>
                <th class="px-4 py-3" [attr.aria-sort]="ariaOrden('ruc')">
                  <button type="button" (click)="ordenar('ruc')" class="hover:underline">
                    RUC <span aria-hidden="true">{{ indicadorOrden('ruc') }}</span>
                  </button>
                </th>
                <th class="px-4 py-3">Tipo</th>
                <th class="px-4 py-3">Ciudad</th>
                <th class="px-4 py-3 text-right">Usuarios</th>
                <th class="px-4 py-3">Estado</th>
                <th class="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              @for (e of empresasFiltradas(); track e.id) {
                <tr class="border-t border-slate-100">
                  <td class="px-4 py-2 font-medium text-slate-800">
                    {{ e.razonSocial }}
                    @if (e.nombreComercial) {
                      <span class="block text-xs font-normal text-slate-600">{{ e.nombreComercial }}</span>
                    }
                  </td>
                  <td class="px-4 py-2 font-mono text-xs text-slate-600">{{ e.ruc }}</td>
                  <td class="px-4 py-2 text-xs text-slate-600">{{ e.tipoCompania ?? '—' }}</td>
                  <td class="px-4 py-2 text-xs text-slate-600">
                    {{ e.ciudad ? e.ciudad + ', ' + (e.provincia ?? '') : '—' }}
                  </td>
                  <td class="px-4 py-2 text-right text-xs text-slate-700">{{ e.totalUsuarios }}</td>
                  <td class="px-4 py-2 text-xs">
                    @if (e.activo) {
                      <span
                        class="inline-block rounded-full bg-green-100 px-2 py-0.5 font-medium text-green-800"
                        >Activa</span
                      >
                    } @else {
                      <span
                        class="inline-block rounded-full bg-slate-200 px-2 py-0.5 font-medium text-slate-700"
                        >Inactiva</span
                      >
                    }
                  </td>
                  <td class="px-4 py-2 text-right text-xs">
                    <button
                      type="button"
                      (click)="abrirEmpresa(e)"
                      [disabled]="abriendoId() === e.id"
                      class="rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      {{ abriendoId() === e.id ? 'Abriendo…' : 'Abrir' }}
                    </button>
                    <button
                      type="button"
                      (click)="editarEmpresa(e, $event)"
                      class="ml-1 rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700 hover:bg-slate-50"
                    >
                      Editar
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
          <p
            class="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500 shadow-sm"
          >
            Cargando empresas…
          </p>
        } @else if (empresasFiltradas().length === 0) {
          <p
            class="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500 shadow-sm"
          >
            {{
              empresas().length === 0
                ? 'Todavía no hay empresas registradas.'
                : 'Ninguna coincide con los filtros.'
            }}
          </p>
        } @else {
          @for (e of empresasFiltradas(); track e.id) {
            <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div class="p-3">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0 flex-1">
                    <p class="text-sm font-medium text-slate-800">{{ e.razonSocial }}</p>
                    <p class="mt-0.5 font-mono text-xs text-slate-500">{{ e.ruc }}</p>
                  </div>
                  <div class="shrink-0">
                    @if (e.activo) {
                      <span
                        class="inline-block rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-medium text-green-800"
                      >
                        Activa
                      </span>
                    } @else {
                      <span
                        class="inline-block rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-700"
                      >
                        Inactiva
                      </span>
                    }
                  </div>
                </div>

                <div class="mt-2 grid grid-cols-2 gap-2 text-xs">
                  <div class="flex items-center justify-between rounded-lg bg-slate-50 px-2 py-1">
                    <span class="text-slate-500">Tipo</span>
                    <span class="text-slate-700">{{ e.tipoCompania ?? '—' }}</span>
                  </div>
                  <div class="flex items-center justify-between rounded-lg bg-slate-50 px-2 py-1">
                    <span class="text-slate-500">Usuarios</span>
                    <span class="font-mono text-slate-700">{{ e.totalUsuarios }}</span>
                  </div>
                </div>

                <div
                  class="mt-2 flex items-center justify-between rounded-lg bg-slate-50 px-2 py-1 text-xs"
                >
                  <span class="text-slate-500">Ciudad</span>
                  <span class="truncate text-slate-700">
                    {{ e.ciudad ? e.ciudad + (e.provincia ? ', ' + e.provincia : '') : '—' }}
                  </span>
                </div>
              </div>

              <div class="border-t border-slate-100 p-3">
                <div class="flex gap-2">
                  <button
                    type="button"
                    (click)="abrirEmpresa(e)"
                    [disabled]="abriendoId() === e.id"
                    class="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {{ abriendoId() === e.id ? 'Abriendo…' : 'Abrir' }}
                  </button>
                  <button
                    type="button"
                    (click)="editarEmpresa(e, $event)"
                    class="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    Editar
                  </button>
                </div>
              </div>
            </div>
          }
        }
      </div>
    </div>
  `,
})
export class AdminEmpresasComponent {
  private readonly api = inject(AdminEmpresasService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly empresas = signal<EmpresaAdmin[]>([]);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly mensajeExito = signal<string | null>(null);
  readonly abriendoId = signal<string | null>(null);

  readonly filtroTexto = signal('');
  readonly filtroActivo = signal('');
  readonly orden = signal<{ campo: 'razonSocial' | 'ruc'; ascendente: boolean } | null>(null);
  private readonly comparador = new Intl.Collator('es-EC', { sensitivity: 'base' });

  ordenar(campo: 'razonSocial' | 'ruc'): void {
    this.orden.update(actual => ({ campo, ascendente: actual?.campo !== campo || !actual.ascendente }));
  }

  ariaOrden(campo: 'razonSocial' | 'ruc'): 'ascending' | 'descending' | null {
    const orden = this.orden();
    if (orden?.campo !== campo) return null;
    return orden.ascendente ? 'ascending' : 'descending';
  }

  indicadorOrden(campo: 'razonSocial' | 'ruc'): string {
    const orden = this.ariaOrden(campo);
    if (!orden) return '↕';
    return orden === 'ascending' ? '↑' : '↓';
  }

  readonly empresasFiltradas = computed(() => {
    const q = this.filtroTexto().trim().toLowerCase();
    const activoFiltro = this.filtroActivo();

    const empresas = this.empresas().filter((e) => {
      if (activoFiltro === 'true' && !e.activo) return false;
      if (activoFiltro === 'false' && e.activo) return false;
      if (q) {
        const blob = [e.ruc, e.razonSocial, e.nombreComercial, e.ciudad, e.provincia]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!blob.includes(q)) return false;
      }
      return true;
    });
    const orden = this.orden();
    if (!orden) return empresas;
    const direccion = orden.ascendente ? 1 : -1;
    return empresas.sort((a, b) => direccion * this.comparador.compare(a[orden.campo], b[orden.campo]));
  });

  constructor() {
    // Mensaje de éxito pasado desde otra pantalla (ej: /admin/empresas/:id/editar).
    const state = window.history.state as { exito?: string };
    if (state?.exito) {
      this.mensajeExito.set(state.exito);
      // Limpiar el state para que no se repita si el usuario recarga.
      window.history.replaceState({}, '');
      // Auto-ocultar después de 4 segundos.
      setTimeout(() => this.mensajeExito.set(null), 4000);
    }

    this.cargar();
  }

  private cargar(): void {
    this.cargando.set(true);
    this.error.set(null);
    this.api.listarTodas().subscribe({
      next: (empresas) => {
        this.empresas.set(empresas);
        this.cargando.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(this.mensajeDeError(err, 'No se pudieron cargar las empresas'));
        this.cargando.set(false);
      },
    });
  }

  /** Cambia la empresa activa y navega al panel de control. */
  abrirEmpresa(e: EmpresaAdmin): void {
    this.abriendoId.set(e.id);
    this.error.set(null);
    this.mensajeExito.set(null);

    this.auth.cambiarEmpresa(e.id).subscribe({
      next: () => {
        this.abriendoId.set(null);
        this.mensajeExito.set(`Ahora estás trabajando en ${e.razonSocial}`);
        void this.router.navigateByUrl('/panel-control');
      },
      error: (err: HttpErrorResponse) => {
        this.abriendoId.set(null);
        this.error.set(this.mensajeDeError(err, `No se pudo abrir ${e.razonSocial}`));
      },
    });
  }

  /** Navega al formulario de edición de la empresa. */
  editarEmpresa(e: EmpresaAdmin, evento: Event): void {
    evento.stopPropagation();
    void this.router.navigate(['/admin/empresas', e.id, 'editar']);
  }

  private mensajeDeError(err: HttpErrorResponse, porDefecto: string): string {
    if (err.status === 0) return 'Sin conexión con el servidor';
    if (err.status === 403) return 'Solo el superadmin puede ver esta pantalla';
    const msg = err.error?.message;
    return Array.isArray(msg) ? msg.join(', ') : (msg ?? porDefecto);
  }
}
