import { ReglasClaveComponent } from '../../shared/reglas-clave.component';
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
import { etiquetaRol, ROLES_CREACION, ROLES_TODOS, Rol } from '../../core/roles.util';
import { Empresa, EmpresaService } from '../dashboard/empresa.service';
import {
  UsuarioCandidato,
  UsuarioDeEmpresa,
  UsuariosService,
} from './usuarios.service';

type ModalActivo =
  | { tipo: 'ninguno' }
  | { tipo: 'crear' }
  | { tipo: 'vincular' }
  | { tipo: 'permiso'; usuario: UsuarioDeEmpresa }
  | { tipo: 'reset'; usuario: UsuarioDeEmpresa }
  | { tipo: 'editarNombre'; usuario: UsuarioDeEmpresa };

/** Misma regla del servidor: entre 8 y 72 caracteres y como máximo 72 bytes UTF-8. */
export const passwordTemporalValida = (valor: string): boolean =>
  valor.length >= 8 && valor.length <= 72 && new TextEncoder().encode(valor).length <= 72;

@Component({
  selector: 'app-usuarios',
  imports: [ReglasClaveComponent, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './usuarios.component.html',
})
export class UsuariosComponent {
  private readonly api = inject(UsuariosService);
  private readonly empresaApi = inject(EmpresaService);
  readonly auth = inject(AuthService);

  // Roles disponibles en el dropdown según quién está creando.
  // El superadmin ve todos. El Dueño no ve AUDITOR_EXTERNO (solo lo crea el superadmin).
  readonly rolesCreacion = computed(() =>
    this.auth.esSuperadmin()
      ? ROLES_CREACION
      : ROLES_CREACION.filter((r) => r !== 'AUDITOR_EXTERNO'),
  );
  readonly rolesTodos = ROLES_TODOS;
  readonly etiquetaRol = etiquetaRol;

  readonly usuarios = signal<UsuarioDeEmpresa[]>([]);
  readonly empresaActual = signal<Empresa | null>(null);
  readonly cargando = signal(true);
  readonly errorGeneral = signal<string | null>(null);
  readonly mensajeExito = signal<string | null>(null);

  readonly guardandoRol = signal<string | null>(null);
  readonly guardandoPermiso = signal<string | null>(null);
  readonly guardandoModal = signal(false);

  readonly modal = signal<ModalActivo>({ tipo: 'ninguno' });
  readonly errorModal = signal<string | null>(null);
  readonly duracionPermiso = signal<15 | 30 | 60>(30);
  readonly passwordReset = signal<string>('');
  readonly nombreEdicion = signal<string>('');

  readonly textoBusqueda = signal<string>('');
  readonly candidatos = signal<UsuarioCandidato[]>([]);
  readonly buscando = signal(false);
  readonly usuarioSeleccionado = signal<UsuarioCandidato | null>(null);

  private readonly triggerBusqueda = new Subject<string>();

  readonly formCrear = signal({
    email: '',
    nombreCompleto: '',
    passwordTemporal: '',
    rol: 'CONTADOR' as Rol,
  });

  readonly formVincular = signal({
    email: '',
    rol: 'CONTADOR' as Rol,
  });

  readonly esAdmin = computed(() => {
    const u = this.auth.usuario();
    if (!u) return false;
    return u.esSuperadmin || u.rol === 'ADMIN';
  });

  readonly usuarioDelModal = computed<UsuarioDeEmpresa | null>(() => {
    const m = this.modal();
    if (m.tipo === 'permiso' || m.tipo === 'reset' || m.tipo === 'editarNombre') {
      return m.usuario;
    }
    return null;
  });

  readonly passwordTemporalValida = passwordTemporalValida;

  readonly formCrearValido = computed(() => {
    const f = this.formCrear();
    return (
      f.email.includes('@') &&
      f.nombreCompleto.trim().length >= 3 &&
      passwordTemporalValida(f.passwordTemporal)
    );
  });

  readonly formEditarNombreValido = computed(() => this.nombreEdicion().trim().length >= 3);

  rolCrearEsAuditorExterno = computed(() => this.formCrear().rol === 'AUDITOR_EXTERNO');
  rolVincularEsAuditorExterno = computed(() => this.formVincular().rol === 'AUDITOR_EXTERNO');

  constructor() {
    this.cargar();
    this.cargarEmpresa();

    this.triggerBusqueda
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        switchMap((q) => {
          if (q.trim().length < 2) {
            this.buscando.set(false);
            return of<UsuarioCandidato[]>([]);
          }
          this.buscando.set(true);
          return this.api.buscar(this.empresaId, q);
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
      this.usuarios.set([]);
      this.mensajeExito.set(null);
      this.errorGeneral.set(null);
      this.cargar();
      this.cargarEmpresa();
    });
  }

  private get empresaId(): string {
    return this.auth.usuario()?.empresaId ?? '';
  }

  private cargar(): void {
    this.cargando.set(true);
    this.api.listar(this.empresaId).subscribe({
      next: (u) => {
        this.usuarios.set(u);
        this.cargando.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.errorGeneral.set(this.mensajeDeError(err, 'No se pudo cargar la lista de usuarios'));
        this.cargando.set(false);
      },
    });
  }

  private cargarEmpresa(): void {
    this.empresaApi.obtenerMia().subscribe({
      next: (e) => this.empresaActual.set(e),
      error: () => this.empresaActual.set(null),
    });
  }

  // ---------------------------------------------------------------------------
  // Modales
  // ---------------------------------------------------------------------------

  abrirModal(tipo: 'crear' | 'vincular'): void {
    this.errorModal.set(null);
    this.mensajeExito.set(null);
    this.textoBusqueda.set('');
    this.candidatos.set([]);
    this.usuarioSeleccionado.set(null);

    if (tipo === 'crear') {
      // Precargar con datos de la empresa (si están disponibles)
      const empresa = this.empresaActual();
      this.formCrear.set({
        email: empresa?.emailContacto ?? '',
        nombreCompleto: empresa?.representanteLegalNombre ?? '',
        passwordTemporal: '',
        rol: 'ADMIN',
      });
    }

    this.modal.set({ tipo });
  }

  abrirModalPermiso(u: UsuarioDeEmpresa): void {
    this.errorModal.set(null);
    this.mensajeExito.set(null);
    this.duracionPermiso.set(30);
    this.modal.set({ tipo: 'permiso', usuario: u });
  }

  abrirModalReset(u: UsuarioDeEmpresa): void {
    this.errorModal.set(null);
    this.mensajeExito.set(null);
    this.passwordReset.set('');
    this.modal.set({ tipo: 'reset', usuario: u });
  }

  abrirModalEditarNombre(u: UsuarioDeEmpresa): void {
    this.errorModal.set(null);
    this.mensajeExito.set(null);
    this.nombreEdicion.set(u.usuario.nombreCompleto);
    this.modal.set({ tipo: 'editarNombre', usuario: u });
  }

  cerrarModal(): void {
    this.modal.set({ tipo: 'ninguno' });
    this.errorModal.set(null);
    this.textoBusqueda.set('');
    this.candidatos.set([]);
    this.usuarioSeleccionado.set(null);
    this.nombreEdicion.set('');
  }

  actualizarFormCrear(
    parcial: Partial<{ email: string; nombreCompleto: string; passwordTemporal: string; rol: Rol }>,
  ): void {
    this.formCrear.update((f) => ({ ...f, ...parcial }));
  }

  actualizarFormVincular(parcial: Partial<{ email: string; rol: Rol }>): void {
    this.formVincular.update((f) => ({ ...f, ...parcial }));
  }

  onBuscar(texto: string): void {
    this.textoBusqueda.set(texto);
    this.usuarioSeleccionado.set(null);
    this.triggerBusqueda.next(texto);
  }

  seleccionarCandidato(c: UsuarioCandidato): void {
    this.usuarioSeleccionado.set(c);
    this.textoBusqueda.set(`${c.nombreCompleto} · ${c.email}`);
    this.candidatos.set([]);
  }

  limpiarSeleccion(): void {
    this.usuarioSeleccionado.set(null);
    this.textoBusqueda.set('');
    this.candidatos.set([]);
  }

  confirmarCrear(): void {
    if (!this.formCrearValido()) return;
    this.guardandoModal.set(true);
    this.errorModal.set(null);

    this.api.crear(this.empresaId, this.formCrear()).subscribe({
      next: (res) => {
        this.guardandoModal.set(false);
        this.cerrarModal();
        this.mensajeExito.set(res.mensaje);
        this.errorGeneral.set(null);
        this.formCrear.set({ email: '', nombreCompleto: '', passwordTemporal: '', rol: 'CONTADOR' });
        this.cargar();
      },
      error: (err: HttpErrorResponse) => {
        this.guardandoModal.set(false);
        this.errorModal.set(this.mensajeDeError(err, 'No se pudo crear el usuario'));
      },
    });
  }

  confirmarVincular(): void {
    const sel = this.usuarioSeleccionado();
    if (!sel) return;
    this.guardandoModal.set(true);
    this.errorModal.set(null);

    this.api
      .vincular(this.empresaId, { email: sel.email, rol: this.formVincular().rol })
      .subscribe({
        next: (res) => {
          this.guardandoModal.set(false);
          this.cerrarModal();
          this.mensajeExito.set(res.mensaje);
          this.errorGeneral.set(null);
          this.formVincular.set({ email: '', rol: 'CONTADOR' });
          this.cargar();
        },
        error: (err: HttpErrorResponse) => {
          this.guardandoModal.set(false);
          this.errorModal.set(this.mensajeDeError(err, 'No se pudo vincular el usuario'));
        },
      });
  }

  confirmarPermiso(): void {
    const u = this.usuarioDelModal();
    if (!u) return;
    this.guardandoModal.set(true);
    this.errorModal.set(null);

    this.api
      .actualizarPermisos(this.empresaId, u.usuarioId, {
        permiteEdicionExtra: true,
        duracionMinutos: this.duracionPermiso(),
      })
      .subscribe({
        next: (res) => {
          this.guardandoModal.set(false);
          this.cerrarModal();
          this.mensajeExito.set(res.mensaje);
          this.errorGeneral.set(null);
          this.cargar();
        },
        error: (err: HttpErrorResponse) => {
          this.guardandoModal.set(false);
          this.errorModal.set(this.mensajeDeError(err, 'No se pudo activar el permiso'));
        },
      });
  }

  confirmarReset(): void {
    const u = this.usuarioDelModal();
    if (!u || !passwordTemporalValida(this.passwordReset())) return;
    this.guardandoModal.set(true);
    this.errorModal.set(null);

    this.api.resetPassword(this.empresaId, u.usuarioId, this.passwordReset()).subscribe({
      next: (res) => {
        this.guardandoModal.set(false);
        this.cerrarModal();
        this.mensajeExito.set(res.mensaje);
        this.errorGeneral.set(null);
      },
      error: (err: HttpErrorResponse) => {
        this.guardandoModal.set(false);
        this.errorModal.set(this.mensajeDeError(err, 'No se pudo resetear la contraseña'));
      },
    });
  }

  confirmarEditarNombre(): void {
    const u = this.usuarioDelModal();
    if (!u || !this.formEditarNombreValido()) return;
    this.guardandoModal.set(true);
    this.errorModal.set(null);

    this.api
      .actualizarNombre(this.empresaId, u.usuarioId, {
        nombreCompleto: this.nombreEdicion().trim(),
      })
      .subscribe({
        next: (res) => {
          this.guardandoModal.set(false);
          this.cerrarModal();
          this.mensajeExito.set(res.mensaje);
          this.errorGeneral.set(null);
          this.cargar();
        },
        error: (err: HttpErrorResponse) => {
          this.guardandoModal.set(false);
          this.errorModal.set(this.mensajeDeError(err, 'No se pudo actualizar el nombre'));
        },
      });
  }

  cambiarRol(u: UsuarioDeEmpresa, nuevoRol: Rol): void {
    if (nuevoRol === u.rol) return;
    this.guardandoRol.set(u.usuarioId);
    this.mensajeExito.set(null);
    this.errorGeneral.set(null);

    this.api.actualizar(this.empresaId, u.usuarioId, { rol: nuevoRol }).subscribe({
      next: () => {
        this.guardandoRol.set(null);
        this.mensajeExito.set(
          `Rol de ${u.usuario.nombreCompleto} actualizado a ${etiquetaRol(nuevoRol)}`,
        );
        this.cargar();
      },
      error: (err: HttpErrorResponse) => {
        this.guardandoRol.set(null);
        this.errorGeneral.set(this.mensajeDeError(err, 'No se pudo cambiar el rol'));
        this.usuarios.update((lista) => [...lista]);
      },
    });
  }

  toggleActivo(u: UsuarioDeEmpresa, evento: Event): void {
    const checkbox = evento.target as HTMLInputElement;
    const intentaDesactivar = u.activo;

    if (intentaDesactivar) {
      const confirmado = confirm(
        `¿Desactivar a ${u.usuario.nombreCompleto}? No podrá acceder a esta empresa.`,
      );
      if (!confirmado) {
        checkbox.checked = true;
        return;
      }
    }

    const nuevoEstado = !u.activo;

    this.guardandoRol.set(u.usuarioId);
    this.mensajeExito.set(null);
    this.errorGeneral.set(null);

    this.api.actualizar(this.empresaId, u.usuarioId, { activo: nuevoEstado }).subscribe({
      next: () => {
        this.guardandoRol.set(null);
        this.mensajeExito.set(
          `${u.usuario.nombreCompleto} ${nuevoEstado ? 'activado' : 'desactivado'} correctamente`,
        );
        this.cargar();
      },
      error: (err: HttpErrorResponse) => {
        this.guardandoRol.set(null);
        this.errorGeneral.set(this.mensajeDeError(err, 'No se pudo actualizar el estado'));
        checkbox.checked = u.activo;
        this.usuarios.update((lista) => [...lista]);
      },
    });
  }

  revocarPermiso(u: UsuarioDeEmpresa): void {
    if (!confirm(`¿Revocar el permiso temporal de ${u.usuario.nombreCompleto}?`)) return;

    this.guardandoPermiso.set(u.usuarioId);
    this.mensajeExito.set(null);
    this.errorGeneral.set(null);

    this.api
      .actualizarPermisos(this.empresaId, u.usuarioId, { permiteEdicionExtra: false })
      .subscribe({
        next: (res) => {
          this.guardandoPermiso.set(null);
          this.mensajeExito.set(res.mensaje);
          this.cargar();
        },
        error: (err: HttpErrorResponse) => {
          this.guardandoPermiso.set(null);
          this.errorGeneral.set(this.mensajeDeError(err, 'No se pudo revocar el permiso'));
          this.usuarios.update((lista) => [...lista]);
        },
      });
  }

  cambiarPermisoFirmaXml(u: UsuarioDeEmpresa): void {
    if (!this.auth.esSuperadmin() || this.guardandoPermiso() === u.usuarioId) return;
    this.guardandoPermiso.set(u.usuarioId);
    this.mensajeExito.set(null);
    this.errorGeneral.set(null);
    this.api.actualizarPermisoFirmaXml(this.empresaId, u.usuarioId, !u.permisosExtra.puedeFirmarXml).subscribe({
      next: res => {
        this.guardandoPermiso.set(null);
        this.mensajeExito.set(res.mensaje);
        this.cargar();
      },
      error: (err: HttpErrorResponse) => {
        this.guardandoPermiso.set(null);
        this.errorGeneral.set(this.mensajeDeError(err, 'No se pudo cambiar el permiso de firma XML'));
      },
    });
  }

  minutosRestantes(expiraEn: string): number {
    const ms = new Date(expiraEn).getTime() - Date.now();
    return Math.max(0, Math.ceil(ms / 60_000));
  }

  puedeGestionar(u: UsuarioDeEmpresa): boolean {
    if (u.usuario.esSuperadmin) return false;
    if (u.rol === 'AUDITOR_EXTERNO' && !this.auth.esSuperadmin()) return false;
    return true;
  }

  private mensajeDeError(err: HttpErrorResponse, porDefecto: string): string {
    if (err.status === 0) return 'Sin conexión con el servidor';
    if (err.status === 403) return 'Tu rol no tiene permiso para esta operación';
    const msg = err.error?.message;
    return Array.isArray(msg) ? msg.join(', ') : (msg ?? porDefecto);
  }
}