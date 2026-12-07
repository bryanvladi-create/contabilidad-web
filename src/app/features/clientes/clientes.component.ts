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
  Cliente,
  ClientesService,
  TipoIdentificacion,
} from './clientes.service';

const TIPOS: TipoIdentificacion[] = [
  'RUC',
  'CEDULA',
  'PASAPORTE',
  'CONSUMIDOR_FINAL',
];

/** Teléfono: solo dígitos, con + opcional al inicio. Entre 6 y 13 dígitos. */
const TELEFONO_REGEX = /^\+?\d{6,13}$/;
const NOMBRE_CONSUMIDOR_FINAL = 'CONSUMIDOR FINAL';
const NUMERO_CONSUMIDOR_FINAL = '9999999999999';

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
    case 'CONSUMIDOR_FINAL':
      return /^\d{13}$/.test(valor) ? null : { formatoConsumidorFinal: true };
    default:
      return null;
  }
}

@Component({
  selector: 'app-clientes',
  imports: [ConfirmarContactoComponent, EsqueletoComponent, ReactiveFormsModule, FormsModule],
  templateUrl: './clientes.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientesComponent {
  private readonly api = inject(ClientesService);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly tipos = TIPOS;

  readonly clientes = signal<Cliente[]>([]);
  readonly cargando = signal(true);
  readonly errorCarga = signal<string | null>(null);
  readonly guardando = signal(false);
  readonly errorForm = signal<string | null>(null);
  readonly exito = signal<string | null>(null);

  private readonly dialogoContacto = viewChild.required(ConfirmarContactoComponent);

  readonly modalEditar = signal<Cliente | null>(null);
  readonly guardandoEdicion = signal(false);
  readonly errorEdicion = signal<string | null>(null);

  readonly clienteAEliminar = signal<Cliente | null>(null);
  readonly eliminando = signal(false);
  readonly errorEliminar = signal<string | null>(null);

  readonly filtroActivos = signal<'todos' | 'activos' | 'inactivos'>('activos');

  readonly clientesFiltrados = computed(() => {
    const f = this.filtroActivos();
    const lista = this.clientes();
    if (f === 'activos') return lista.filter((c) => c.activo);
    if (f === 'inactivos') return lista.filter((c) => !c.activo);
    return lista;
  });

  /** CONTADOR, superadmin o permiso temporal de edición vigente (como el servidor). */
  readonly puedeCrear = computed(() => puedeEditar(this.auth.usuario(), 'clientes.escribir', this.reloj.ahora()));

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

  get nombreDeshabilitado(): boolean {
    return this.form.controls.tipoIdentificacion.value === 'CONSUMIDOR_FINAL';
  }

  get nombreDeshabilitadoEdicion(): boolean {
    return (
      this.formEdicion.controls.tipoIdentificacion.value === 'CONSUMIDOR_FINAL'
    );
  }

  get placeholderNombre(): string {
    if (this.nombreDeshabilitado) return '';
    const t = this.form.controls.tipoIdentificacion.value;
    return t === 'RUC' ? 'CLIENTE S.A.' : 'María Fernanda López';
  }

  constructor() {
    this.cargar();

    // Form de crear: reacciona al cambio de tipo.
    this.form.controls.tipoIdentificacion.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((tipo) => {
        if (tipo === 'CONSUMIDOR_FINAL') {
          this.form.controls.identificacion.setValue(NUMERO_CONSUMIDOR_FINAL);
          this.form.controls.identificacion.disable();
          this.form.controls.razonSocial.setValue(NOMBRE_CONSUMIDOR_FINAL);
          this.form.controls.razonSocial.disable();
        } else {
          this.form.controls.identificacion.enable();
          if (
            this.form.controls.identificacion.value === NUMERO_CONSUMIDOR_FINAL
          ) {
            this.form.controls.identificacion.setValue('');
          }
          this.form.controls.razonSocial.enable();
          if (
            this.form.controls.razonSocial.value === NOMBRE_CONSUMIDOR_FINAL
          ) {
            this.form.controls.razonSocial.setValue('');
          }
        }
        this.form.controls.identificacion.updateValueAndValidity();
      });

    // Form de editar: reacciona al cambio de tipo.
    this.formEdicion.controls.tipoIdentificacion.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((tipo) => {
        if (tipo === 'CONSUMIDOR_FINAL') {
          this.formEdicion.controls.identificacion.setValue(
            NUMERO_CONSUMIDOR_FINAL,
          );
          this.formEdicion.controls.identificacion.disable();
          this.formEdicion.controls.razonSocial.setValue(
            NOMBRE_CONSUMIDOR_FINAL,
          );
          this.formEdicion.controls.razonSocial.disable();
        } else {
          this.formEdicion.controls.identificacion.enable();
          if (
            this.formEdicion.controls.identificacion.value ===
            NUMERO_CONSUMIDOR_FINAL
          ) {
            this.formEdicion.controls.identificacion.setValue('');
          }
          this.formEdicion.controls.razonSocial.enable();
          if (
            this.formEdicion.controls.razonSocial.value ===
            NOMBRE_CONSUMIDOR_FINAL
          ) {
            this.formEdicion.controls.razonSocial.setValue('');
          }
        }
        this.formEdicion.controls.identificacion.updateValueAndValidity();
      });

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
        this.clientes.set(lista);
        this.cargando.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.errorCarga.set(
          this.mensajeDeError(err, 'No se pudo cargar la lista de clientes'),
        );
        this.cargando.set(false);
      },
    });
  }

  // ---------------------------------------------------------------------------
  // Filtros en vivo de los inputs (bloquean tipeo inválido)
  // ---------------------------------------------------------------------------

  /** Identificación: solo dígitos (RUC/CEDULA/CONSUMIDOR_FINAL) o alfanumérico (PASAPORTE). */
  onIdentificacionInput(event: Event, editar = false): void {
    const form = editar ? this.formEdicion : this.form;
    const input = event.target as HTMLInputElement;
    const tipo = form.controls.tipoIdentificacion.value;
    let valor = input.value;

    if (tipo === 'RUC' || tipo === 'CEDULA' || tipo === 'CONSUMIDOR_FINAL') {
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

    valor = valor.replace(/[^\d+]/g, '');
    valor = valor.replace(/(?!^)\+/g, '');

    if (valor !== input.value) {
      input.value = valor;
      form.controls.telefono.setValue(valor);
    }
  }

  // ---------------------------------------------------------------------------
  // Crear
  // ---------------------------------------------------------------------------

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
          this.clientes.update((lista) => [...lista, nuevo]);
          this.exito.set(`Cliente "${nuevo.razonSocial}" creado`);
          // Reactivar los controles antes del reset.
          this.form.controls.razonSocial.enable();
          this.form.controls.identificacion.enable();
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
            this.mensajeDeError(err, 'No se pudo crear el cliente'),
          );
          this.guardando.set(false);
        },
      });
  }

  // ---------------------------------------------------------------------------
  // Editar
  // ---------------------------------------------------------------------------

  abrirModalEditar(cliente: Cliente): void {
    this.modalEditar.set(cliente);
    this.errorEdicion.set(null);

    // Reactivar los controles por si el cliente anterior era CONSUMIDOR_FINAL.
    this.formEdicion.controls.razonSocial.enable();
    this.formEdicion.controls.identificacion.enable();

    this.formEdicion.patchValue({
      tipoIdentificacion: cliente.tipoIdentificacion,
      identificacion: cliente.identificacion,
      razonSocial: cliente.razonSocial,
      direccion: cliente.direccion ?? '',
      telefono: cliente.telefono ?? '',
      email: cliente.email ?? '',
      activo: cliente.activo,
    });

    if (cliente.tipoIdentificacion === 'CONSUMIDOR_FINAL') {
      this.formEdicion.controls.identificacion.setValue(
        NUMERO_CONSUMIDOR_FINAL,
      );
      this.formEdicion.controls.identificacion.disable();
      this.formEdicion.controls.razonSocial.setValue(NOMBRE_CONSUMIDOR_FINAL);
      this.formEdicion.controls.razonSocial.disable();
    }
  }

  cerrarModalEditar(): void {
    if (this.guardandoEdicion()) return;
    this.modalEditar.set(null);
    this.errorEdicion.set(null);
  }

  confirmarEdicion(contactoConfirmado = false): void {
    if (this.guardandoEdicion()) return;
    const cliente = this.modalEditar();
    if (!cliente) return;

    if (this.formEdicion.invalid) {
      this.formEdicion.markAllAsTouched();
      this.errorEdicion.set('Revisa los campos obligatorios');
      return;
    }

    const v = this.formEdicion.getRawValue();
    if (!contactoConfirmado) {
      const cambios = cambiosDeContacto(cliente, v);
      if (cambios.length) {
        this.dialogoContacto().mostrar(cambios);
        return;
      }
    }
    this.guardandoEdicion.set(true);
    this.errorEdicion.set(null);

    this.api
      .actualizar(cliente.id, {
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
          this.clientes.update((lista) =>
            lista.map((c) =>
              c.id === actualizado.id ? { ...c, ...actualizado } : c,
            ),
          );
          this.exito.set(`Cliente "${actualizado.razonSocial}" actualizado`);
          this.guardandoEdicion.set(false);
          this.cerrarModalEditar();
        },
        error: (err: HttpErrorResponse) => {
          this.errorEdicion.set(
            this.mensajeDeError(err, 'No se pudo actualizar el cliente'),
          );
          this.guardandoEdicion.set(false);
        },
      });
  }

  // ---------------------------------------------------------------------------
  // Eliminar
  // ---------------------------------------------------------------------------

  abrirModalEliminar(cliente: Cliente): void {
    this.clienteAEliminar.set(cliente);
    this.errorEliminar.set(null);
  }

  cerrarModalEliminar(): void {
    if (this.eliminando()) return;
    this.clienteAEliminar.set(null);
    this.errorEliminar.set(null);
  }

  ejecutarEliminar(): void {
    const cliente = this.clienteAEliminar();
    if (!cliente) return;
    this.eliminando.set(true);
    this.errorEliminar.set(null);

    this.api.eliminar(cliente.id).subscribe({
      next: (res) => {
        this.clientes.update((lista) =>
          lista.filter((c) => c.id !== cliente.id),
        );
        this.exito.set(res.mensaje);
        this.eliminando.set(false);
        this.cerrarModalEliminar();
      },
      error: (err: HttpErrorResponse) => {
        this.errorEliminar.set(
          this.mensajeDeError(err, 'No se pudo eliminar el cliente'),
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