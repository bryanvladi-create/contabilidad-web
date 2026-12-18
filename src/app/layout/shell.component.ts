import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { interval } from 'rxjs';
import { AuthService, EmpresaAcceso } from '../core/auth.service';
import { ROLES_AUDITORIA } from '../core/permisos.util';
import { puedeAccederPorRol, rutaActivaPermitida } from '../core/rol.guard';
import { Rol, etiquetaRol } from '../core/roles.util';

interface ItemLink {
  tipo: 'link';
  etiqueta: string;
  ruta: string;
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
  requiereEmpresa?: boolean;
}

type ItemMenu = ItemLink | ItemGrupo;

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex h-dvh overflow-hidden bg-slate-100">
      <a href="#contenido-principal" (click)="enfocarContenido($event, contenido)"
        class="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-slate-900">
        Ir al contenido
      </a>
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
        id="menu-principal"
        class="panel-lateral fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 md:visible flex-col overflow-y-auto border-r border-slate-800 text-slate-200 motion-safe:transition-transform motion-safe:duration-200 md:static md:translate-x-0"
        [class.invisible]="!sidebarAbierto()"
        [class.menu-contraido]="sidebarContraido()"
        [class.-translate-x-full]="!sidebarAbierto()"
        (keydown.escape)="cerrarSidebar(); abrirMenu.focus()"
        aria-label="Menú principal"
      >
        <div
          class="flex items-center justify-between border-b border-slate-800 px-5 py-4"
        >
          <a routerLink="/" (click)="cerrarSidebar()" class="flex min-w-0 items-center gap-3 rounded-lg">
            <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-sky-300 text-slate-950" aria-hidden="true">
              <svg class="size-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" viewBox="0 0 24 24">
                <path d="M5 18V6a2 2 0 0 1 2-2h12v16H7a2 2 0 0 1 0-4h12M9 8h6m-6 4h4" />
              </svg>
            </span>
            <span class="text-sm font-semibold leading-tight tracking-tight text-white">Contabilidad General</span>
          </a>
          <button
            type="button"
            (click)="cerrarSidebar(); abrirMenu.focus()"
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

        <nav aria-label="Navegación de la aplicación" class="flex-1 space-y-1 px-3 py-4">
          @for (item of menuFiltrado(); track item.etiqueta) {
            @if (item.tipo === 'link') {
              <a
                [routerLink]="item.ruta"
                routerLinkActive="enlace-activo" ariaCurrentWhenActive="page"
                (click)="cerrarSidebar()"
                class="enlace-menu flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-white/5"
              >
                <svg class="size-4 shrink-0 text-sky-300" fill="none" stroke="currentColor" stroke-width="1.7" viewBox="0 0 24 24" aria-hidden="true">
                  @if (item.ruta === '/panel-control') { <path d="M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z" /> }
                  @else { <path d="M6 3h12v18H6zM9 8h6M9 12h6m-6 4h4" /> }
                </svg>
                {{ item.etiqueta }}
              </a>
            } @else {
              <div>
                <button
                  type="button"
                  (click)="toggleGrupo(item.etiqueta)"
                  [attr.aria-expanded]="!estaColapsado(item.etiqueta)"
                  class="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-200 hover:bg-white/5"
                >
                  <span class="flex items-center gap-2.5">
                    <svg class="size-4 shrink-0 text-sky-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      @switch (item.etiqueta) {
                        @case ('Contabilidad') { <path d="M5 4h14v16H5zM9 8h6m-6 4h6m-6 4h3" /> }
                        @case ('Reportes') { <path d="M4 4v16h16M8 16v-5m5 5V7m5 9v-7" /> }
                        @case ('Terceros') { <path d="M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-5 8v-1a5 5 0 0 1 10 0v1m3-13a3 3 0 0 1 0 6m1 2a4 4 0 0 1 4 4v1" /> }
                        @case ('Operaciones') { <path d="M4 7h16v12H4zM9 7V4h6v3M4 11h16" /> }
                        @case ('Bancos') { <path d="m3 8 9-5 9 5M4 10h16M6 10v7m6-7v7m6-7v7M3 20h18" /> }
                        @case ('Nómina') { <path d="M3 7h18v12H3zM9 7V4h6v3M3 12h18m-10 0v2h2v-2" /> }
                        @case ('SRI') { <path d="M12 3l8 3v5c0 5-3 8-8 10-5-2-8-5-8-10V6l8-3Zm-3 9 2 2 4-4" /> }
                        @default { <path d="M4 5h16M4 12h16M4 19h16M8 3v4m8 3v4m-6 3v4" /> }
                      }
                    </svg>
                    {{ item.etiqueta }}
                  </span>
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
                  <div class="ml-3 space-y-0.5 border-l border-slate-700/70 pl-2">
                    @for (sub of item.items; track sub.ruta) {
                      <a
                        [routerLink]="sub.ruta"
                        routerLinkActive="enlace-activo" ariaCurrentWhenActive="page"
                        (click)="cerrarSidebar()"
                        class="enlace-menu block rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-white/5"
                      >
                        {{ sub.etiqueta }}
                      </a>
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
            <!-- Controles independientes para menú móvil y de escritorio -->
            <button #abrirMenu
              type="button"
              (click)="toggleSidebar()"
              aria-controls="menu-principal" [attr.aria-expanded]="sidebarAbierto()"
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

            <button type="button" (click)="sidebarContraido.set(!sidebarContraido())"
              aria-controls="menu-principal" [attr.aria-expanded]="!sidebarContraido()"
              class="hidden shrink-0 rounded-lg p-2 text-slate-700 hover:bg-slate-100 md:block"
              [attr.aria-label]="sidebarContraido() ? 'Mostrar menú lateral' : 'Contraer menú lateral'">
              <svg class="size-5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 5h18v14H3zM9 5v14" />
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

        <main #contenido id="contenido-principal" tabindex="-1" class="flex-1 overflow-auto focus:outline-none">
          <div class="mx-auto w-full max-w-7xl p-4 sm:p-6">
            @if (mostrarPantalla()) {
              <router-outlet />
            }
          </div>
        </main>
      </div>
    </div>
  `,
  styles: `
    .panel-lateral {
      background: radial-gradient(ellipse at top left, #18324c, transparent 16rem), #111b2d;
    }

    @media (min-width: 48rem) {
      .panel-lateral.menu-contraido { display: none; }
    }

    .enlace-menu.enlace-activo {
      background-color: #203b57;
      box-shadow: inset 2px 0 #7dd3fc;
      color: #f0f9ff;
    }
  `,
})
export class ShellComponent {
  readonly auth = inject(AuthService);

  enfocarContenido(evento: Event, contenido: HTMLElement): void {
    evento.preventDefault();
    contenido.focus();
  }
  private readonly router = inject(Router);
  readonly etiquetaRol = etiquetaRol;

  readonly errorCambio = signal<string | null>(null);
  readonly mostrarPantalla = signal(true);

  readonly sidebarAbierto = signal(false);
  readonly sidebarContraido = signal(false);

  private readonly ahora = signal(Date.now());

  private readonly gruposColapsados = signal(new Set(['Reportes', 'Terceros', 'Operaciones', 'Bancos', 'Nómina', 'SRI', 'Gestión']));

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

  private readonly rolesContables: Rol[] = [
    'ADMIN', 'CONTADOR', 'AUDITOR', 'AUDITOR_INTERNO', 'AUDITOR_EXTERNO', 'LECTURA',
  ];

  private readonly menuCompleto: ItemMenu[] = [
    this.enlace('Panel de control', '/panel-control', { requiereEmpresa: true }),
    this.grupo('Contabilidad', [
      this.enlace('Plan de cuentas', '/plan-cuentas'),
      this.enlace('Libro diario', '/libro-diario'),
      this.enlace('Libro mayor', '/libro-mayor'),
      this.enlace('Períodos contables', '/periodos-contables'),
      this.enlace('Activos Fijos', '/activos-fijos'),
    ]),
    this.grupo('Reportes', [
      this.enlace('Balance de comprobación', '/balance-comprobacion'),
      this.enlace('Estados financieros', '/estados-financieros'),
      this.enlace('Notas por período', '/notas-periodo'),
      this.enlace('Compras', '/reportes/compras'),
      this.enlace('Ventas', '/reportes/ventas'),
      this.enlace('Antigüedad de saldos', '/reportes/antiguedad'),
    ]),
    this.grupo('Terceros', [
      this.enlace('Clientes', '/clientes'),
      this.enlace('Proveedores', '/proveedores'),
    ]),
    this.grupo('Operaciones', [this.enlace('Compras', '/compras'), this.enlace('Ventas', '/ventas'), this.enlace('Devoluciones', '/devoluciones')]),
    this.grupo('Inventario', [
      this.enlace('Productos', '/inventario/productos'),
      this.enlace('Kardex', '/inventario/kardex'),
      this.enlace('Contabilización', '/inventario/contabilizacion'),
    ]),
    this.grupo('Configuración', [this.enlace('Formas de pago', '/configuracion/formas-pago')]),
    this.grupo('Bancos', [
      this.enlace('Conciliación bancaria', '/conciliacion-bancaria', {
        rolesPermitidos: ['CONTADOR'], permiteExtra: true,
      }),
    ]),
    this.grupo('Nómina', [
      this.enlace('Rol de pagos', '/rol-pagos', {
        rolesPermitidos: ['ADMIN', 'CONTADOR'], permiteExtra: true,
      }),
    ]),
    this.grupo('SRI', [
      this.enlace('Centro SRI', '/sri'),
      this.enlace('Renta / Formulario 103', '/formulario-103'),
      this.enlace('IVA / Formulario 104', '/formulario-104'),
      this.enlace('Retenciones', '/retenciones'),
    ]),
    this.enlace('Auditoría', '/auditoria', {
      rolesPermitidos: [...ROLES_AUDITORIA], requiereEmpresa: true,
    }),
    this.grupo('Gestión', [
      this.enlace('Empresas', '/admin/empresas', { soloSuperadmin: true }),
      this.enlace('Usuarios', '/usuarios', { rolesPermitidos: ['ADMIN'], requiereEmpresa: true }),
      this.enlace('Responsables de informes', '/responsables-empresa', {
        rolesPermitidos: ['ADMIN'], requiereEmpresa: true,
      }),
      this.enlace('Superadmins', '/admin/superadmins', { soloSuperadmin: true }),
    ], false),
    this.enlace('Ayuda', '/ayuda', { requiereEmpresa: true }),
  ];

  private enlace(etiqueta: string, ruta: string, acceso: Partial<Pick<ItemLink,
    'rolesPermitidos' | 'requiereEmpresa' | 'soloSuperadmin' | 'permiteExtra'>> = {}): ItemLink {
    return { tipo: 'link', etiqueta, ruta, rolesPermitidos: this.rolesContables, ...acceso };
  }

  private grupo(etiqueta: string, items: ItemLink[], requiereEmpresa = true): ItemGrupo {
    return { tipo: 'grupo', etiqueta, items, requiereEmpresa };
  }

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
    this.abrirGrupoActivo(this.router.url);
    this.router.events.pipe(takeUntilDestroyed()).subscribe(evento => {
      if (evento instanceof NavigationEnd) this.abrirGrupoActivo(evento.urlAfterRedirects);
    });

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

  private abrirGrupoActivo(url: string): void {
    const ruta = url.split(/[?#]/)[0];
    const grupo = this.menuCompleto.find(item =>
      item.tipo === 'grupo' && item.items.some(sub => ruta === sub.ruta || ruta.startsWith(sub.ruta + '/')));
    if (grupo && this.estaColapsado(grupo.etiqueta)) this.toggleGrupo(grupo.etiqueta);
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