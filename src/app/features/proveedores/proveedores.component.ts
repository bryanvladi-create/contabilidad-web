import { cambiosDeContacto, ConfirmarContactoComponent } from '../../shared/confirmar-contacto.component';
import { viewChild } from '@angular/core';
import { EsqueletoComponent } from '../../shared/esqueleto.component';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AbstractControl,
  FormsModule,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/auth.service';
import { puedeEditar } from '../../core/permisos.util';
import { RelojService } from '../../core/reloj.service';
import {
  Proveedor,
  ProveedoresService,
  TipoIdentificacion,
} from './proveedores.service';

/** Proveedores: sin CONSUMIDOR_FINAL. Un proveedor emite factura. */
const TIPOS: TipoIdentificacion[] = ['RUC', 'CEDULA', 'PASAPORTE'];

/** Teléfono: solo dígitos, con + opcional al inicio. Entre 6 y 13 dígitos. */
const TELEFONO_REGEX = /^\+?\d{6,13}$/;

function identificacionSegunTipo(
  control: AbstractControl,
): ValidationErrors | null {
  const tipo = control.parent?.get('tipoIdentificacion')?.value as
    | TipoIdentificacion
    | undefined;
  const valor = String(control.value ?? '').trim();

  if (!valor) return { required: true };

  switch (tipo) {
    case 'RUC':
      return /^\d{13}$/.test(valor) ? null : { formatoRuc: true };
    case 'CEDULA':
      return /^\d{10}$/.test(valor) ? null : { formatoCedula: true };
    case 'PASAPORTE':
      return /^[A-Za-z0-9]{5,20}$/.test(valor)
        ? null
        : { formatoPasaporte: true };
    default:
      return null;
  }
}

@Component({
  selector: 'app-proveedores',
  imports: [ConfirmarContactoComponent, EsqueletoComponent, ReactiveFormsModule, FormsModule],
  templateUrl: './proveedores.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProveedoresComponent {
  private readonly api = inject(ProveedoresService);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly tipos = TIPOS;

  readonly proveedores = signal<Proveedor[]>([]);
  readonly cargando = signal(true);
  readonly errorCarga = signal<string | null>(null);
  readonly guardando = signal(false);
  readonly errorForm = signal<string | null>(null);
  readonly exito = signal<string | null>(null);

  private readonly dialogoContacto = viewChild.required(ConfirmarContactoComponent);

  readonly modalEditar = signal<Proveedor | null>(null);
  readonly guardandoEdicion = signal(false);
  readonly errorEdicion = signal<string | null>(null);

  readonly proveedorAEliminar = signal<Proveedor | null>(null);
  readonly eliminando = signal(false);
  readonly errorEliminar = signal<string | null>(null);

  readonly filtroActivos = signal<'todos' | 'activos' | 'inactivos'>('activos');

  readonly proveedoresFiltrados = computed(() => {
    const f = this.filtroActivos();
    const lista = this.proveedores();
    if (f === 'activos') return lista.filter((p) => p.activo);
    if (f === 'inactivos') return lista.filter((p) => !p.activo);
    return lista;
  });

  /** CONTADOR, superadmin o permiso temporal de edición vigente (como el servidor). */
  readonly puedeCrear = computed(() => puedeEditar(this.auth.usuario(), 'proveedores.escribir', this.reloj.ahora()));

  readonly form = this.fb.group({
    tipoIdentificacion: ['RUC' as TipoIdentificacion, Validators.required],
    identificacion: [
      '',
      [
        Validators.required,
        Validators.maxLength(20),
        identificacionSegunTipo,
      ],
    ],
    razonSocial: ['', [Validators.required, Validators.maxLength(300)]],
    direccion: ['', [Validators.maxLength(300)]],
    telefono: [
      '',
      [
        Validators.required,
        Validators.pattern(TELEFONO_REGEX),
        Validators.maxLength(14),
      ],
    ],
    email: [
      '',
      [
        Validators.required,
        Validators.email,
        Validators.maxLength(150),
      ],
    ],
  });

  readonly formEdicion = this.fb.group({
    tipoIdentificacion: ['RUC' as TipoIdentificacion, Validators.required],
    identificacion: [
      '',
      [
        Validators.required,
        Validators.maxLength(20),
        identificacionSegunTipo,
      ],
    ],
    razonSocial: ['', [Validators.required, Validators.maxLength(300)]],
    direccion: ['', [Validators.maxLength(300)]],
    telefono: [
      '',
      [
        Validators.required,
        Validators.pattern(TELEFONO_REGEX),
        Validators.maxLength(14),
      ],
    ],
    email: [
      '',
      [
        Validators.required,
        Validators.email,
        Validators.maxLength(150),
      ],
    ],
    activo: [true],
  });

  // ---------------------------------------------------------------------------
  // Labels dinámicos según tipo de identificación
  // (getters, NO computed: computed() no reacciona a FormControl)
  // ---------------------------------------------------------------------------

  get labelNombre(): string {
    const t = this.form.controls.tipoIdentificacion.value;
    return t === 'RUC' ? 'Razón social' : 'Nombres y apellidos';
  }

  get labelNombreEdicion(): string {
    const t = this.formEdicion.controls.tipoIdentificacion.value;
    return t === 'RUC' ? 'Razón social' : 'Nombres y apellidos';
  }

  get placeholderNombre(): string {
    const t = this.form.controls.tipoIdentificacion.value;
    return t === 'RUC' ? 'PROVEEDOR S.A.' : 'María Fernanda López';
  }

  constructor() {
    this.cargar();

    this.form.controls.tipoIdentificacion.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() =>
        this.form.controls.identificacion.updateValueAndValidity(),
      );

    this.formEdicion.controls.tipoIdentificacion.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() =>
        this.formEdicion.controls.identificacion.updateValueAndValidity(),
      );

    this.auth.empresaCambiando$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.filtroActivos.set('activos');
      this.cerrarModalEditar();
      this.cerrarModalEliminar();
      this.cargar();
    });
  }

  private cargar(): void {
    this.cargando.set(true);
    this.errorCarga.set(null);
    this.api.listar().subscribe({
      next: (lista) => {
        this.proveedores.set(lista);
        this.cargando.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.errorCarga.set(
          this.mensajeDeError(err, 'No se pudo cargar la lista de proveedores'),
        );
        this.cargando.set(false);
      },
    });
  }

  // ---------------------------------------------------------------------------
  // Filtros en vivo de los inputs (bloquean tipeo inválido)
  // ---------------------------------------------------------------------------

  /** Identificación: solo dígitos (RUC/CEDULA) o alfanumérico (PASAPORTE). */
  onIdentificacionInput(event: Event, editar = false): void {
    const form = editar ? this.formEdicion : this.form;
    const input = event.target as HTMLInputElement;
    const tipo = form.controls.tipoIdentificacion.value;
    let valor = input.value;

    if (tipo === 'RUC' || tipo === 'CEDULA') {
      valor = valor.replace(/\D/g, '');
    } else if (tipo === 'PASAPORTE') {
      valor = valor.replace(/[^A-Za-z0-9]/g, '');
    }

    if (valor !== input.value) {
      input.value = valor;
      form.controls.identificacion.setValue(valor);
    }
  }

  /** Teléfono: solo dígitos, con + opcional al inicio. Sin espacios ni símbolos. */
  onTelefonoInput(event: Event, editar = false): void {
    const form = editar ? this.formEdicion : this.form;
    const input = event.target as HTMLInputElement;
    let valor = input.value;

    // Quitar todo lo que no sea dígito o +
    valor = valor.replace(/[^\d+]/g, '');
    // Solo permitir + en la primera posición
    valor = valor.replace(/(?!^)\+/g, '');

    if (valor !== input.value) {
      input.value = valor;
      form.controls.telefono.setValue(valor);
    }
  }

  guardar(): void {
    this.errorForm.set(null);
    this.exito.set(null);

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorForm.set('Revisa los campos obligatorios');
      return;
    }

    const v = this.form.getRawValue();
    this.guardando.set(true);

    this.api
      .crear({
        tipoIdentificacion: v.tipoIdentificacion,
        identificacion: v.identificacion.trim(),
        razonSocial: v.razonSocial.trim(),
        direccion: v.direccion.trim() || undefined,
        telefono: v.telefono.trim(),
        email: v.email.trim(),
      })
      .subscribe({
        next: (nuevo) => {
          this.proveedores.update((lista) => [...lista, nuevo]);
          this.exito.set(`Proveedor "${nuevo.razonSocial}" creado`);
          this.form.reset({
            tipoIdentificacion: 'RUC',
            identificacion: '',
            razonSocial: '',
            direccion: '',
            telefono: '',
            email: '',
          });
          this.guardando.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.errorForm.set(
            this.mensajeDeError(err, 'No se pudo crear el proveedor'),
          );
          this.guardando.set(false);
        },
      });
  }

  abrirModalEditar(proveedor: Proveedor): void {
    this.modalEditar.set(proveedor);
    this.errorEdicion.set(null);
    this.formEdicion.patchValue({
      tipoIdentificacion: proveedor.tipoIdentificacion,
      identificacion: proveedor.identificacion,
      razonSocial: proveedor.razonSocial,
      direccion: proveedor.direccion ?? '',
      telefono: proveedor.telefono ?? '',
      email: proveedor.email ?? '',
      activo: proveedor.activo,
    });
  }

  cerrarModalEditar(): void {
    if (this.guardandoEdicion()) return;
    this.modalEditar.set(null);
    this.errorEdicion.set(null);
  }

  confirmarEdicion(contactoConfirmado = false): void {
    if (this.guardandoEdicion()) return;
    const proveedor = this.modalEditar();
    if (!proveedor) return;

    if (this.formEdicion.invalid) {
      this.formEdicion.markAllAsTouched();
      this.errorEdicion.set('Revisa los campos obligatorios');
      return;
    }

    const v = this.formEdicion.getRawValue();
    if (!contactoConfirmado) {
      const cambios = cambiosDeContacto(proveedor, v);
      if (cambios.length) {
        this.dialogoContacto().mostrar(cambios);
        return;
      }
    }
    this.guardandoEdicion.set(true);
    this.errorEdicion.set(null);

    this.api
      .actualizar(proveedor.id, {
        tipoIdentificacion: v.tipoIdentificacion,
        identificacion: v.identificacion.trim(),
        razonSocial: v.razonSocial.trim(),
        direccion: v.direccion.trim(),
        telefono: v.telefono.trim(),
        email: v.email.trim(),
        activo: v.activo,
      })
      .subscribe({
        next: (actualizado) => {
          this.proveedores.update((lista) =>
            lista.map((p) =>
              p.id === actualizado.id ? { ...p, ...actualizado } : p,
            ),
          );
          this.exito.set(`Proveedor "${actualizado.razonSocial}" actualizado`);
          this.guardandoEdicion.set(false);
          this.cerrarModalEditar();
        },
        error: (err: HttpErrorResponse) => {
          this.errorEdicion.set(
            this.mensajeDeError(err, 'No se pudo actualizar el proveedor'),
          );
          this.guardandoEdicion.set(false);
        },
      });
  }

  abrirModalEliminar(proveedor: Proveedor): void {
    this.proveedorAEliminar.set(proveedor);
    this.errorEliminar.set(null);
  }

  cerrarModalEliminar(): void {
    if (this.eliminando()) return;
    this.proveedorAEliminar.set(null);
    this.errorEliminar.set(null);
  }

  ejecutarEliminar(): void {
    const proveedor = this.proveedorAEliminar();
    if (!proveedor) return;
    this.eliminando.set(true);
    this.errorEliminar.set(null);

    this.api.eliminar(proveedor.id).subscribe({
      next: (res) => {
        this.proveedores.update((lista) =>
          lista.filter((p) => p.id !== proveedor.id),
        );
        this.exito.set(res.mensaje);
        this.eliminando.set(false);
        this.cerrarModalEliminar();
      },
      error: (err: HttpErrorResponse) => {
        this.errorEliminar.set(
          this.mensajeDeError(err, 'No se pudo eliminar el proveedor'),
        );
        this.eliminando.set(false);
      },
    });
  }

  private mensajeDeError(err: HttpErrorResponse, porDefecto: string): string {
    if (err.status === 0) return 'Sin conexión con el servidor';
    if (err.status === 403) return 'Tu rol no tiene permiso para esta operación';
    const msg = err.error?.message;
    return Array.isArray(msg) ? msg.join(', ') : (msg ?? porDefecto);
  }
}