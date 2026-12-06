import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { interval } from 'rxjs';
import { AuthService, EmpresaAcceso } from '../core/auth.service';
import { ROLES_AUDITORIA } from '../core/permisos.util';
import { puedeAccederPorRol, rutaActivaPermitida } from '../core/rol.guard';
import { Rol, etiquetaRol } from '../core/roles.util';

interface ItemLink {
  tipo: 'link';
  etiqueta: string;
  ruta: string;
  listo: boolean;
  rolesPermitidos: Rol[];
  soloSuperadmin?: boolean;
  requiereEmpresa?: boolean;
  /** Un permiso temporal de edición vigente equivale a CONTADOR (como en el servidor). */
  permiteExtra?: boolean;
}

interface ItemGrupo {
  tipo: 'grupo';
  etiqueta: string;
  items: ItemLink[];
  rolesPermitidos: Rol[];
  soloSuperadmin?: boolean;
  requiereEmpresa?: boolean;
}

type ItemMenu = ItemLink | ItemGrupo;

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex h-screen overflow-hidden bg-slate-100">
      <!-- Backdrop móvil -->
      @if (sidebarAbierto()) {
        <div
          class="fixed inset-0 z-40 bg-slate-900/60 md:hidden"
          (click)="cerrarSidebar()"
          aria-hidden="true"
        ></div>
      }

      <!-- Sidebar -->
      <aside
        class="fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col overflow-y-auto bg-slate-900 text-slate-200 transition-transform duration-200 ease-in-out md:static md:translate-x-0"
        [class.-translate-x-full]="!sidebarAbierto()"
        aria-label="Menú principal"
      >
        <div
          class="flex items-center justify-between border-b border-slate-800 px-5 py-4"
        >
          <div>
            <p class="text-lg font-semibold text-white">Contabilidad General</p>
            <p class="text-xs text-slate-400">Gestión contable</p>
          </div>
          <button
            type="button"
            (click)="cerrarSidebar()"
            class="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white md:hidden"
            aria-label="Cerrar menú"
          >
            <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        <nav class="flex-1 space-y-1 p-2">
          @for (item of menuFiltrado(); track item.etiqueta) {
            @if (item.tipo === 'link') {
              @if (item.listo) {
                <a
                  [routerLink]="item.ruta"
                  routerLinkActive="bg-slate-800 text-white"
                  (click)="cerrarSidebar()"
                  class="block rounded-lg px-3 py-1.5 text-sm hover:bg-slate-800"
                >
                  {{ item.etiqueta }}
                </a>
              } @else {
                <span
                  class="flex cursor-not-allowed items-center justify-between rounded-lg px-3 py-1.5 text-sm text-slate-500"
                >
                  {{ item.etiqueta }}
                  <span class="text-[10px] uppercase tracking-wide">pronto</span>
                </span>
              }
            } @else {
              <div>
                <button
                  type="button"
                  (click)="toggleGrupo(item.etiqueta)"
                  [attr.aria-expanded]="!estaColapsado(item.etiqueta)"
                  class="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-400 hover:bg-slate-800"
                >
                  <span>{{ item.etiqueta }}</span>
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    class="h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform duration-200"
                    [class.rotate-90]="!estaColapsado(item.etiqueta)"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m9 18 6-6-6-6"></path>
                  </svg>
                </button>

                @if (!estaColapsado(item.etiqueta)) {
                  <div class="mt-1 space-y-0.5 pl-2">
                    @for (sub of item.items; track sub.ruta) {
                      @if (sub.listo) {
                        <a
                          [routerLink]="sub.ruta"
                          routerLinkActive="bg-slate-800 text-white"
                          (click)="cerrarSidebar()"
                          class="block rounded-lg px-3 py-1 text-sm text-slate-300 hover:bg-slate-800"
                        >
                          {{ sub.etiqueta }}
                        </a>
                      } @else {
                        <span
                          class="flex cursor-not-allowed items-center justify-between rounded-lg px-3 py-1 text-sm text-slate-500"
                        >
                          {{ sub.etiqueta }}
                          <span class="text-[10px] uppercase tracking-wide">pronto</span>
                        </span>
                      }
                    }
                  </div>
                }
              </div>
            }
          }
        </nav>
      </aside>

      <!-- Contenido -->
      <div class="flex min-w-0 flex-1 flex-col">
        <header
          class="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 sm:gap-4 sm:px-6"
        >
          <div class="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <!-- Hamburguesa (solo móvil) -->
            <button
              type="button"
              (click)="toggleSidebar()"
              class="shrink-0 rounded-lg p-2 text-slate-700 hover:bg-slate-100 md:hidden"
              aria-label="Abrir menú"
            >
              <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M4 6h16M4 12h16M4 18h16"
                />
              </svg>
            </button>

            @if (auth.empresas().length > 1) {
              <label for="empresa-activa" class="sr-only">Empresa activa</label>
              <select
                id="empresa-activa"
                (change)="cambiarEmpresa($event)"
                class="min-w-0 max-w-full truncate rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800 sm:max-w-xs sm:px-3"
              >
                @for (e of auth.empresas(); track e.id) {
                  <option [value]="e.id" [selected]="e.id === auth.usuario()?.empresaId">
                    {{ etiqueta(e) }}
                  </option>
                }
              </select>
            } @else if (auth.empresas().length === 1) {
              <p class="min-w-0 truncate text-sm font-medium text-slate-800">
                {{ etiqueta(auth.empresas()[0]) }}
              </p>
            } @else if (sinEmpresaActiva()) {
              <p class="min-w-0 truncate text-sm font-medium text-amber-700">
                <span class="sm:hidden">Sin empresa activa</span>
                <span class="hidden sm:inline">
                  Sin empresa activa — crea o selecciona una para empezar
                </span>
              </p>
            }

            @if (minutosRestantes(); as min) {
              <span
                class="hidden shrink-0 rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800 sm:inline-block"
                title="Permiso temporal de edición otorgado por el administrador."
              >
                Modo edición - quedan {{ min }} min
              </span>
            }

            @if (errorCambio()) {
              <span class="hidden truncate text-sm text-red-600 sm:inline">
                {{ errorCambio() }}
              </span>
            }
          </div>

          <div class="flex shrink-0 items-center gap-1 sm:gap-3">
            <div class="hidden text-right lg:block">
              <p class="text-sm font-medium text-slate-900">
                {{ auth.usuario()?.nombreCompleto }}
              </p>
              <p class="text-xs text-slate-500">
                {{ auth.esSuperadmin() ? 'Superadmin' : etiquetaRol(auth.usuario()?.rol) }}
              </p>
            </div>
            <a
              routerLink="/mi-perfil"
              class="rounded-lg border border-slate-300 px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-50 sm:px-3 sm:text-sm"
            >
              <span class="hidden sm:inline">Mi perfil</span>
              <span class="sm:hidden">Perfil</span>
            </a>
            <button
              type="button"
              (click)="auth.logout()"
              class="rounded-lg border border-slate-300 px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-50 sm:px-3 sm:text-sm"
            >
              Salir
            </button>
          </div>
        </header>

        <main class="flex-1 overflow-auto">
          <div class="mx-auto w-full max-w-7xl p-4 sm:p-6">
            @if (mostrarPantalla()) {
              <router-outlet />
            }
          </div>
        </main>
      </div>
    </div>
  `,
})
export class ShellComponent {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly etiquetaRol = etiquetaRol;

  readonly errorCambio = signal<string | null>(null);
  readonly mostrarPantalla = signal(true);

  /** Estado del sidebar en móvil (< md). En desktop siempre está visible. */
  readonly sidebarAbierto = signal(false);

  private readonly ahora = signal(Date.now());

  /**
   * Grupos colapsados por defecto. Agrega aquí las etiquetas de los grupos
   * que quieras que arranquen cerrados (ej: 'Gestión', 'Reportes'...).
   */
  private readonly gruposColapsados = signal<Set<string>>(new Set(['Gestión']));

  /** true si es superadmin y todavía no eligió/creó ninguna empresa. */
  readonly sinEmpresaActiva = computed(
    () => this.auth.esSuperadmin() && !this.auth.usuario()?.empresaId,
  );

  readonly minutosRestantes = computed<number | null>(() => {
    const expira = this.auth.usuario()?.permisosExtra?.expiraEn;
    if (!expira) return null;
    const ms = new Date(expira).getTime() - this.ahora();
    if (ms <= 0) return null;
    return Math.ceil(ms / 60_000);
  });

  private readonly menuCompleto: ItemMenu[] = [
    {
      tipo: 'link',
      etiqueta: 'Panel de control',
      ruta: '/panel-control',
      listo: true,
      rolesPermitidos: [
        'ADMIN',
        'CONTADOR',
        'AUDITOR',
        'AUDITOR_INTERNO',
        'AUDITOR_EXTERNO',
        'LECTURA',
      ],
      requiereEmpresa: true,
    },
    {
      tipo: 'grupo',
      etiqueta: 'Contabilidad',
      rolesPermitidos: [
        'ADMIN',
        'CONTADOR',
        'AUDITOR',
        'AUDITOR_INTERNO',
        'AUDITOR_EXTERNO',
        'LECTURA',
      ],
      requiereEmpresa: true,
      items: [
        {
          tipo: 'link',
          etiqueta: 'Plan de cuentas',
          ruta: '/plan-cuentas',
          listo: true,
          rolesPermitidos: [
            'ADMIN',
            'CONTADOR',
            'AUDITOR',
            'AUDITOR_INTERNO',
            'AUDITOR_EXTERNO',
            'LECTURA',
          ],
        },
        {
          tipo: 'link',
          etiqueta: 'Libro diario',
          ruta: '/libro-diario',
          listo: true,
          rolesPermitidos: [
            'ADMIN',
            'CONTADOR',
            'AUDITOR',
            'AUDITOR_INTERNO',
            'AUDITOR_EXTERNO',
            'LECTURA',
          ],
        },
        {
          tipo: 'link',
          etiqueta: 'Libro mayor',
          ruta: '/libro-mayor',
          listo: true,
          rolesPermitidos: [
            'ADMIN',
            'CONTADOR',
            'AUDITOR',
            'AUDITOR_INTERNO',
            'AUDITOR_EXTERNO',
            'LECTURA',
          ],
        },
        {
          tipo: 'link',
          etiqueta: 'Balance de comprobación',
          ruta: '/balance-comprobacion',
          listo: true,
          rolesPermitidos: [
            'ADMIN',
            'CONTADOR',
            'AUDITOR',
            'AUDITOR_INTERNO',
            'AUDITOR_EXTERNO',
            'LECTURA',
          ],
        },
        {
          tipo: 'link',
          etiqueta: 'Estados financieros',
          ruta: '/estados-financieros',
          listo: true,
          rolesPermitidos: [
            'ADMIN',
            'CONTADOR',
            'AUDITOR',
            'AUDITOR_INTERNO',
            'AUDITOR_EXTERNO',
            'LECTURA',
          ],
        },
        {
          tipo: 'link',
          etiqueta: 'Períodos contables',
          ruta: '/periodos-contables',
          listo: true,
          rolesPermitidos: [
            'ADMIN',
            'CONTADOR',
            'AUDITOR',
            'AUDITOR_INTERNO',
            'AUDITOR_EXTERNO',
            'LECTURA',
          ],
        },
        {
          tipo: 'link',
          etiqueta: 'Notas por período',
          ruta: '/notas-periodo',
          listo: true,
          rolesPermitidos: [
            'ADMIN',
            'CONTADOR',
            'AUDITOR',
            'AUDITOR_INTERNO',
            'AUDITOR_EXTERNO',
            'LECTURA',
          ],
        },
        {
          tipo: 'link',
          etiqueta: 'IVA / Formulario 104',
          ruta: '/formulario-104',
          listo: true,
          rolesPermitidos: ['ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA'],
        },
        {
          tipo: 'link',
          etiqueta: 'Conciliación bancaria',
          ruta: '/conciliacion-bancaria',
          listo: true,
          rolesPermitidos: ['CONTADOR'],
          permiteExtra: true,
        },
      ],
    },
    {
      tipo: 'grupo',
      etiqueta: 'Terceros',
      rolesPermitidos: [
        'ADMIN',
        'CONTADOR',
        'AUDITOR',
        'AUDITOR_INTERNO',
        'AUDITOR_EXTERNO',
        'LECTURA',
      ],
      requiereEmpresa: true,
      items: [
        {
          tipo: 'link',
          etiqueta: 'Clientes',
          ruta: '/clientes',
          listo: true,
          rolesPermitidos: [
            'ADMIN',
            'CONTADOR',
            'AUDITOR',
            'AUDITOR_INTERNO',
            'AUDITOR_EXTERNO',
            'LECTURA',
          ],
        },
        {
          tipo: 'link',
          etiqueta: 'Proveedores',
          ruta: '/proveedores',
          listo: true,
          rolesPermitidos: [
            'ADMIN',
            'CONTADOR',
            'AUDITOR',
            'AUDITOR_INTERNO',
            'AUDITOR_EXTERNO',
            'LECTURA',
          ],
        },
      ],
    },
    {
      tipo: 'grupo',
      etiqueta: 'Gestión',
      rolesPermitidos: ['ADMIN'],
      items: [
        {
          tipo: 'link',
          etiqueta: 'Usuarios',
          ruta: '/usuarios',
          listo: true,
          rolesPermitidos: ['ADMIN'],
          requiereEmpresa: true,
        },
        {
          tipo: 'link',
          etiqueta: 'Responsables de informes',
          ruta: '/responsables-empresa',
          listo: true,
          rolesPermitidos: ['ADMIN'],
          requiereEmpresa: true,
        },
        {
          tipo: 'link',
          etiqueta: 'Superadmins',
          ruta: '/admin/superadmins',
          listo: true,
          rolesPermitidos: ['ADMIN'],
          soloSuperadmin: true,
        },
        {
          tipo: 'link',
          etiqueta: 'Empresas',
          ruta: '/admin/empresas',
          listo: true,
          rolesPermitidos: ['ADMIN'],
          soloSuperadmin: true,
        },
      ],
    },
    {
      tipo: 'link',
      etiqueta: 'Auditoría',
      ruta: '/auditoria',
      listo: true,
      rolesPermitidos: [...ROLES_AUDITORIA],
      requiereEmpresa: true,
    },

  ];

  readonly menuFiltrado = computed<ItemMenu[]>(() => {
    const usuario = this.auth.usuario();
    const ahora = this.ahora();
    const esSuper = this.auth.esSuperadmin();
    const sinEmpresa = this.sinEmpresaActiva();

    const puedeVerItem = (item: ItemLink): boolean => {
      if (item.soloSuperadmin) return esSuper;
      if (item.requiereEmpresa && sinEmpresa) return false;
      // Misma regla que el guard de rutas y el RolesGuard del servidor (incluye el vencimiento del permiso temporal).
      return puedeAccederPorRol(usuario, item.rolesPermitidos, false, item.permiteExtra === true, ahora);
    };

    return this.menuCompleto
      .filter((item) => {
        if (item.requiereEmpresa && sinEmpresa) return false;
        if (item.tipo === 'link') return puedeVerItem(item);
        return item.items.some((sub) => puedeVerItem(sub));
      })
      .map((item) => {
        if (item.tipo === 'link') return item;
        return {
          ...item,
          items: item.items.filter((sub) => puedeVerItem(sub)),
        };
      })
      .filter((item) => {
        if (item.tipo === 'link') return true;
        return item.items.length > 0;
      });
  });

  private readonly cdr = inject(ChangeDetectorRef);

  constructor() {
    this.auth.empresaCambiando$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.mostrarPantalla.set(false);
      this.cdr.detectChanges();
      setTimeout(() => this.mostrarPantalla.set(true));
    });

    interval(30_000)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.ahora.set(Date.now()));
  }

  toggleSidebar(): void {
    this.sidebarAbierto.update((v) => !v);
  }

  cerrarSidebar(): void {
    if (this.sidebarAbierto()) this.sidebarAbierto.set(false);
  }

  toggleGrupo(etiqueta: string): void {
    this.gruposColapsados.update((s) => {
      const copia = new Set(s);
      if (copia.has(etiqueta)) copia.delete(etiqueta);
      else copia.add(etiqueta);
      return copia;
    });
  }

  estaColapsado(etiqueta: string): boolean {
    return this.gruposColapsados().has(etiqueta);
  }

  etiqueta(e: EmpresaAcceso): string {
    const razon = e.razonSocial;
    const ruc = e.ruc;
    return `${razon} · RUC ${ruc}`;
  }

  cambiarEmpresa(evento: Event): void {
    const select = evento.target as HTMLSelectElement;
    this.errorCambio.set(null);

    this.auth.cambiarEmpresa(select.value).subscribe({
      next: () => {
        // La sesión ya trae el rol efectivo de la empresa nueva: si la pantalla actual deja de estar permitida, al panel.
        if (!rutaActivaPermitida(this.auth.usuario(), this.router.url, this.router.config)) {
          void this.router.navigateByUrl('/panel-control');
        }
      },
      error: () => {
        select.value = this.auth.usuario()?.empresaId ?? '';
        this.errorCambio.set('No se pudo cambiar de empresa');
      },
    });
  }
}