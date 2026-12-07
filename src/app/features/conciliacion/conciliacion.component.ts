import { EsqueletoComponent } from '../../shared/esqueleto.component';
import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { puedeEditar } from '../../core/permisos.util';
import { RelojService } from '../../core/reloj.service';
import { PlanCuenta, PlanCuentasService } from '../plan-cuentas/plan-cuentas.service';
import { ConciliacionService, SolicitudConciliacion } from './conciliacion.service';
import {
  ConciliacionGuardada,
  ENCABEZADO_CSV,
  ETIQUETA_ESTADO,
  FormatoFecha,
  ResultadoConciliacion,
  TransaccionBancaria,
  construirMapeo,
  construirCsv,
  decodificarCsv,
  etiquetaTipo,
  fechaCorta,
  libroDentroDelRango,
  mensajeError,
  rangoExtracto,
  totalesPorTipo,
  validarCsvPrevio,
  validarTolerancia,
  MAX_BYTES_CSV,
} from './conciliacion.util';

type Pestana = 'conciliados' | 'pendientesBanco' | 'pendientesLibros';
const PASO_LISTA = 100;

@Component({
  selector: 'app-conciliacion',
  standalone: true,
  imports: [EsqueletoComponent, FormsModule, DecimalPipe, DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-4">
      <header class="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 class="text-xl font-semibold text-slate-900">Conciliación bancaria</h1>
          <p class="text-sm text-slate-500">
            Compara un extracto bancario en CSV con los asientos confirmados de una cuenta. Revisa el extracto y el cruce de movimientos antes de guardar el resultado en el historial.
          </p>
        </div>
        @if (resultado()) {
          <button type="button" (click)="nuevaConciliacion()"
            [disabled]="cargando() || leyendoArchivo()"
            class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 sm:w-auto">
            Nueva conciliación
          </button>
        }
      </header>

      @if (!puedeConciliar()) {
        <div class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="alert">
          Tu rol no permite conciliar. Esta operación está reservada al Contador (o a un permiso temporal de
          edición vigente); el servidor lo verifica en cada solicitud.
        </div>
      }

      <!-- ===================== Formulario ===================== -->
      <fieldset [disabled]="!puedeConciliar() || cargando() || leyendoArchivo()"
        class="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 md:grid-cols-4">
        <label class="text-sm sm:col-span-2 md:col-span-3">
          <span class="block text-slate-600">Cuenta de banco <span class="text-red-500">*</span></span>
          <select id="cuenta-conciliacion" [ngModel]="cuentaId()" (ngModelChange)="cuentaId.set($event)"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50">
            <option value="">— Selecciona una cuenta —</option>
            @for (c of cuentasElegibles(); track c.id) {
              <option [value]="c.id">{{ c.codigo }} — {{ c.nombre }}</option>
            }
          </select>
          @if (cargandoCuentas()) {
            <span class="mt-1 block text-xs text-slate-500">Cargando cuentas...</span>
          } @else if (errorCuentas()) {
            <span class="mt-1 block text-xs text-red-700">{{ errorCuentas() }}</span>
          } @else if (cuentasElegibles().length === 0) {
            <span class="mt-1 block text-xs text-amber-700">
              No hay cuentas de activo (naturaleza deudora) que acepten movimientos. Revisa el
              <a routerLink="/plan-cuentas" class="underline">plan de cuentas</a>.
            </span>
          }
          <label class="mt-1 flex items-center gap-2 text-xs text-slate-500">
            <input type="checkbox" [ngModel]="todasLasCuentas()" (ngModelChange)="todasLasCuentas.set($event)" />
            Mostrar todas las cuentas que aceptan movimiento
          </label>
        </label>

        <label class="text-sm">
          <span class="block text-slate-600">Tolerancia (días)</span>
          <input id="tolerancia-dias" type="number" inputmode="numeric" min="0" max="365" step="1" [ngModel]="toleranciaDias()"
            (ngModelChange)="toleranciaDias.set($event)"
            class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50" />
          <span class="mt-1 block text-xs text-slate-500">Diferencia máxima de fecha entre banco y libros (0–365).</span>
        </label>

        <div class="grid gap-3 sm:col-span-2 sm:grid-cols-2 md:col-span-4 md:grid-cols-4">
          <p class="text-sm text-slate-600 sm:col-span-2 md:col-span-4">
            Para verificar saldos, indica el período completo del extracto y sus saldos inicial y final.
          </p>
          <label class="text-sm text-slate-600">
            Inicio del período
            <input type="date" [ngModel]="fechaDesde()" (ngModelChange)="fechaDesde.set($event)"
              class="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label class="text-sm text-slate-600">
            Fin del período
            <input type="date" [ngModel]="fechaHasta()" (ngModelChange)="fechaHasta.set($event)"
              class="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label class="text-sm text-slate-600">
            Saldo inicial del banco
            <input type="text" inputmode="decimal" maxlength="20" [ngModel]="saldoInicialBanco()"
              (ngModelChange)="saldoInicialBanco.set($event)" placeholder="0.00"
              class="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label class="text-sm text-slate-600">
            Saldo final del banco
            <input type="text" inputmode="decimal" maxlength="20" [ngModel]="saldoFinalBanco()"
              (ngModelChange)="saldoFinalBanco.set($event)" placeholder="0.00"
              class="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
        </div>

        <div class="space-y-2 sm:col-span-2 md:col-span-4">
          <div class="flex flex-wrap items-center gap-2 text-sm">
            <span class="text-slate-600">Extracto <span class="text-red-500">*</span></span>
            <button type="button" (click)="modo.set('archivo')"
              [class]="modo() === 'archivo' ? 'rounded-lg bg-slate-900 px-3 py-1 text-xs text-white' : 'rounded-lg border border-slate-300 px-3 py-1 text-xs text-slate-700'">
              Subir archivo
            </button>
            <button type="button" (click)="modo.set('pegar')"
              [class]="modo() === 'pegar' ? 'rounded-lg bg-slate-900 px-3 py-1 text-xs text-white' : 'rounded-lg border border-slate-300 px-3 py-1 text-xs text-slate-700'">
              Pegar texto
            </button>
            <button type="button" (click)="descargarPlantilla()"
              class="rounded-lg border border-slate-300 px-3 py-1 text-xs text-slate-700 hover:bg-slate-50">
              Descargar plantilla
            </button>
          </div>

          @if (modo() === 'archivo') {
            <input id="archivo-csv" type="file" accept=".csv,text/csv,text/plain" (change)="alElegirArchivo($event)"
              class="block w-full text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:text-slate-700 hover:file:bg-slate-200" />
            @if (nombreArchivo()) {
              <p class="text-xs text-slate-600">
                Archivo: <strong>{{ nombreArchivo() }}</strong>
                @if (avisoCodificacion()) { <span class="text-amber-700"> · {{ avisoCodificacion() }}</span> }
              </p>
            }
          } @else {
            <textarea id="texto-csv" rows="6" [ngModel]="csv()" (ngModelChange)="csv.set($event)"
              [placeholder]="ejemploCsv"
              class="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"></textarea>
          }
          <p class="text-xs text-slate-500">
            Formato canónico: <code>{{ encabezadoCsv }}</code>, fecha <code>YYYY-MM-DD</code>, monto positivo con hasta
            dos decimales y tipo <code>CREDITO</code> (entra dinero) o <code>DEBITO</code> (sale dinero), vistos desde el
            banco. También se aceptan separadores <code>;</code>, tabulación o <code>|</code>, encabezados habituales
            (Fecha, Detalle, Importe, Retiros, Depósitos...), fechas DD/MM/AAAA e importes como 1.234,56 cuando no haya
            ambigüedad. Máximo 1 MiB y 5000 movimientos.
          </p>
          <details class="rounded-lg border border-slate-200 p-3 text-sm" [open]="tieneOpciones()">
            <summary class="cursor-pointer text-slate-600">Opciones de importación (solo si el archivo no se reconoce)</summary>
            <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
              @for (c of columnasMapeo; track c.clave) {
                <label class="text-xs text-slate-600">
                  Columna de {{ c.etiqueta }}
                  <input type="text" [id]="'mapeo-' + c.clave" [ngModel]="columnas()[c.clave] ?? ''"
                    (ngModelChange)="cambiarColumna(c.clave, $event)" placeholder="nombre o número"
                    class="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
                </label>
              }
              <label class="text-xs text-slate-600">
                Orden de las fechas
                <select id="formato-fecha" [ngModel]="formatoFecha()" (ngModelChange)="formatoFecha.set($event)"
                  class="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
                  <option value="">Automático</option>
                  <option value="DMY">Día/Mes/Año</option>
                  <option value="MDY">Mes/Día/Año</option>
                  <option value="YMD">Año-Mes-Día</option>
                </select>
              </label>
              <label class="flex items-center gap-2 text-xs text-slate-600 sm:col-span-2">
                <input type="checkbox" id="monto-con-signo" [ngModel]="montoConSigno()" (ngModelChange)="montoConSigno.set($event)" />
                El monto trae signo: negativo = débito (sale dinero), positivo = crédito (entra)
              </label>
            </div>
            <p class="mt-2 text-xs text-slate-500">
              Débito/crédito se leen desde el banco. Las columnas «debe/haber» no se interpretan porque cambian de
              sentido según el banco.
            </p>
          </details>
        </div>

        <div class="flex items-end sm:col-span-2 md:col-span-4">
          <button type="button" id="btn-conciliar" (click)="conciliar()"
            [disabled]="cargando() || !puedeConciliar() || !cuentaId()"
            class="w-full rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 sm:w-auto">
            {{ cargando() ? 'Procesando…' : 'Revisar extracto' }}
          </button>
        </div>
      </fieldset>

      @if (error()) {
        <div class="rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">
          {{ error() }}
          <button type="button" class="ml-2 underline" (click)="error.set(null)">cerrar</button>
        </div>
      }
      @if (revision(); as revision) {
        <section aria-label="Vista previa del extracto" class="space-y-3 rounded-xl border border-sky-200 bg-white p-4">
          <h2 class="font-semibold text-slate-900">Vista previa del extracto</h2>
          <p class="text-sm text-slate-700">{{ revision.resultado.totalTransaccionesBanco }} movimientos leídos ·
            {{ revision.resultado.totalConciliadas }} conciliados · {{ revision.resultado.pendientesEnBanco.length }} pendientes en el banco</p>
          @if (revision.resultado.importacion; as importacion) {
            <dl class="flex flex-wrap gap-x-5 gap-y-2 text-sm">
              @for (columna of importacion.columnas; track columna.campo) {
                <div><dt class="font-medium text-slate-700">{{ etiquetaColumna[columna.campo] }}</dt>
                  <dd>{{ columna.encabezado }} (columna {{ columna.numero }})</dd></div>
              }
            </dl>
          }
          @if (muestraRevision().length) {
            <div class="overflow-x-auto">
              <table class="w-full text-left text-sm">
                <thead class="border-b border-slate-200 text-slate-600">
                  <tr><th class="p-2">Fecha</th><th class="p-2">Descripción</th><th class="p-2">Tipo</th><th class="p-2 text-right">Importe</th></tr>
                </thead>
                <tbody>
                  @for (fila of muestraRevision(); track $index) {
                    <tr class="border-b border-slate-100">
                      <td class="p-2">{{ fecha(fila.fecha) }}</td><td class="p-2">{{ fila.descripcion }}</td>
                      <td class="p-2">{{ etiquetaTipo(fila.tipo) }}</td><td class="p-2 text-right">{{ fila.monto | number:'1.2-2' }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
          @if (!revisionVigente()) {
            <p role="status" class="text-sm text-amber-800">Cambiaste el extracto o sus filtros. Vuelve a revisar antes de guardar.</p>
          } @else {
            <p class="text-xs text-slate-600">Al guardar, se vuelve a cruzar el extracto con los asientos vigentes.</p>
          }
          <button type="button" (click)="guardarRevision()" [disabled]="cargando() || !revisionVigente() || !puedeConciliar()"
            class="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">Guardar conciliación</button>
        </section>
      }
      @if (exito()) {
        <div class="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{{ exito() }}</div>
      }

      <!-- ===================== Historial ===================== -->
      <section class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Historial de conciliaciones">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-sm font-semibold uppercase tracking-wide text-slate-500">Historial guardado</h2>
          <button type="button" (click)="cargarHistorial()" [disabled]="cargandoHistorial()"
            class="rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50">Actualizar</button>
        </div>
        @if (errorHistorial()) {
          <p class="mt-2 text-sm text-red-700" role="alert">{{ errorHistorial() }}</p>
        }
        @if (cargandoHistorial()) {
          <p class="mt-2 text-sm text-slate-500">Cargando historial...</p>
        } @else if (historial().length === 0 && !errorHistorial()) {
          <p class="mt-2 text-sm italic text-slate-500">Todavía no hay conciliaciones guardadas.</p>
        } @else {
          <div class="mt-2 overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead class="text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th class="px-2 py-1">Ejecutada</th><th class="px-2 py-1">Cuenta</th><th class="px-2 py-1">Extracto</th>
                  <th class="px-2 py-1">Usuario</th><th class="px-2 py-1 text-right">Mov.</th><th class="px-2 py-1 text-right">Conc.</th>
                  <th class="px-2 py-1">Estado</th><th class="px-2 py-1"></th>
                </tr>
              </thead>
              <tbody>
                @for (h of historial(); track h.id) {
                  <tr class="border-t border-slate-100" [class.bg-slate-50]="h.id === guardadaId()">
                    <td class="px-2 py-1.5 text-slate-700">{{ h.creadoEn | date: 'dd/MM/yyyy HH:mm' }}</td>
                    <td class="px-2 py-1.5 text-slate-700">{{ h.cuenta ? h.cuenta.codigo + ' — ' + h.cuenta.nombre : h.cuentaId }}</td>
                    <td class="px-2 py-1.5 text-slate-600">{{ fecha(h.fechaDesde) }} – {{ fecha(h.fechaHasta) }} · ±{{ h.toleranciaDias }} d</td>
                    <td class="px-2 py-1.5 text-slate-600">{{ h.creadoPor.nombreCompleto ?? '' }}</td>
                    <td class="px-2 py-1.5 text-right font-mono">{{ h.totalMovimientos }}</td>
                    <td class="px-2 py-1.5 text-right font-mono">{{ h.totalConciliados }}</td>
                    <td class="px-2 py-1.5 text-slate-600">{{ etiquetaEstado[h.estado] }}</td>
                    <td class="px-2 py-1.5 text-right whitespace-nowrap">
                      @if (confirmandoEliminarId() === h.id) {
                        <span class="text-xs text-amber-800">¿Eliminar del historial?</span>
                        <button type="button" (click)="eliminar(h)" [disabled]="eliminandoId() === h.id"
                          class="ml-2 rounded-lg bg-red-600 px-2 py-1 text-xs text-white disabled:opacity-50">{{ eliminandoId() === h.id ? 'Eliminando...' : 'Sí, eliminar' }}</button>
                        <button type="button" (click)="confirmandoEliminarId.set(null)" class="ml-1 rounded-lg border border-slate-300 px-2 py-1 text-xs">No</button>
                      } @else {
                        <button type="button" (click)="abrir(h)" [disabled]="abriendoId() === h.id"
                          class="rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50">{{ abriendoId() === h.id ? 'Abriendo...' : 'Abrir' }}</button>
                        <button type="button" (click)="confirmandoEliminarId.set(h.id)"
                          class="ml-1 rounded-lg border border-red-200 px-2 py-1 text-xs text-red-700 hover:bg-red-50">Eliminar</button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <p class="mt-2 text-xs text-slate-500">Eliminar solo la oculta del historial (queda registrado quién y cuándo); no modifica asientos ni la contabilidad.</p>
        }
      </section>

      @if (resultado(); as r) {
        @if (vistaGuardada(); as v) {
          <div class="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900" data-testid="aviso-guardada" role="status">
            Resultado guardado el {{ v.creadoEn | date: 'dd/MM/yyyy HH:mm' }}{{ v.creadoPor.nombreCompleto ? ' por ' + v.creadoPor.nombreCompleto : '' }}.
            Es el resultado de ese momento: no se recalcula con asientos posteriores. Para comparar con la contabilidad actual, ejecuta una nueva conciliación.
          </div>
        }

        <div class="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700" role="status">
          @if (r.verificacionSaldos; as saldos) {
            @if (saldos.coinciden && !r.pendientesEnBanco.length && !r.pendientesEnLibros.length) {
              Saldos verificados y sin movimientos pendientes.
            } @else {
              Conciliación pendiente de revisión.
              @if (!saldos.extractoConsistente) {
                El saldo inicial del banco más los movimientos del CSV difiere del saldo final indicado.
              }
            }
            <p>Período {{ fecha(saldos.fechaDesde) }} a {{ fecha(saldos.fechaHasta) }}.</p>
            <p>Diferencia banco − libros al inicio: {{ importeCentavos(saldos.diferenciaInicialCentavos) }} USD.
              Al cierre: {{ importeCentavos(saldos.diferenciaFinalCentavos) }} USD.</p>
          } @else {
            Resultado del cruce de movimientos. Saldos del período sin verificar.
          }
        </div>

        <!-- ===================== Resumen ===================== -->
        <section class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Resumen de la conciliación">
          <div class="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <p class="text-xs uppercase tracking-wide text-slate-500">Movimientos del banco</p>
            <p class="text-2xl font-semibold text-slate-900">{{ r.totalTransaccionesBanco }}</p>
            <p class="mt-1 text-xs text-slate-600">Entradas &#36;{{ totalesExtracto().creditos | number: '1.2-2' }}</p>
            <p class="text-xs text-slate-600">Salidas &#36;{{ totalesExtracto().debitos | number: '1.2-2' }}</p>
          </div>
          <div class="rounded-xl border border-emerald-200 bg-emerald-50 p-3 shadow-sm">
            <p class="text-xs uppercase tracking-wide text-emerald-700">Conciliados</p>
            <p class="text-2xl font-semibold text-emerald-900">{{ r.conciliados.length }}</p>
            <p class="mt-1 text-xs text-emerald-800">Entradas &#36;{{ totalesConciliados().creditos | number: '1.2-2' }}</p>
            <p class="text-xs text-emerald-800">Salidas &#36;{{ totalesConciliados().debitos | number: '1.2-2' }}</p>
          </div>
          <div class="rounded-xl border border-amber-200 bg-amber-50 p-3 shadow-sm">
            <p class="text-xs uppercase tracking-wide text-amber-700">Pendientes en banco</p>
            <p class="text-2xl font-semibold text-amber-900">{{ r.pendientesEnBanco.length }}</p>
            <p class="mt-1 text-xs text-amber-800">Entradas &#36;{{ totalesBanco().creditos | number: '1.2-2' }}</p>
            <p class="text-xs text-amber-800">Salidas &#36;{{ totalesBanco().debitos | number: '1.2-2' }}</p>
          </div>
          <div class="rounded-xl border border-amber-200 bg-amber-50 p-3 shadow-sm">
            <p class="text-xs uppercase tracking-wide text-amber-700">Pendientes en libros</p>
            <p class="text-2xl font-semibold text-amber-900">{{ pendientesLibrosVista().length }}</p>
            <p class="mt-1 text-xs text-amber-800">Entradas &#36;{{ totalesLibros().creditos | number: '1.2-2' }}</p>
            <p class="text-xs text-amber-800">Salidas &#36;{{ totalesLibros().debitos | number: '1.2-2' }}</p>
            @if (soloRangoExtracto() && ocultosPorRango() > 0) {
              <p class="mt-1 text-xs text-amber-800">{{ ocultosPorRango() }} movimiento(s) históricos fuera de la ventana están ocultos.</p>
            }
          </div>
        </section>

        <p class="text-xs text-slate-500">
          Tolerancia aplicada: {{ toleranciaUsada() }} día(s). Solo se consideran asientos confirmados de la cuenta elegida
          dentro del período del extracto ± tolerancia. Cada movimiento se empareja una sola vez por importe, tipo y fecha.
          Los resultados históricos ya guardados conservan los datos con los que fueron calculados originalmente.
        </p>

        <!-- ===================== Pestañas ===================== -->
        <div class="flex flex-wrap gap-2" role="tablist">
          @for (p of pestanas; track p.id) {
            <button type="button" role="tab" [attr.aria-selected]="pestana() === p.id" (click)="elegirPestana(p.id)"
              [class]="pestana() === p.id ? 'rounded-lg bg-slate-900 px-3 py-1.5 text-sm text-white' : 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50'">
              {{ p.etiqueta }} ({{ cantidad(p.id) }})
            </button>
          }
        </div>

        @switch (pestana()) {
          @case ('conciliados') {
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-sm text-slate-600">Movimientos del banco emparejados con un asiento.</p>
              @if (r.conciliados.length) {
                <button type="button" (click)="exportar('conciliados')"
                  class="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50">Descargar CSV</button>
              }
            </div>
            <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table class="w-full text-left text-sm">
                <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th class="px-3 py-2">Fecha banco</th><th class="px-3 py-2">Descripción</th>
                    <th class="px-3 py-2">Tipo</th><th class="px-3 py-2 text-right">Monto</th>
                    <th class="px-3 py-2">Asiento</th><th class="px-3 py-2">Fecha libro</th><th class="px-3 py-2">Glosa</th>
                  </tr>
                </thead>
                <tbody>
                  @for (c of conciliadosVisibles(); track $index) {
                    <tr class="border-t border-slate-100 hover:bg-slate-50">
                      <td class="px-3 py-2 text-slate-700">{{ fecha(c.banco.fecha) }}</td>
                      <td class="px-3 py-2 text-slate-700">{{ c.banco.descripcion }}</td>
                      <td class="px-3 py-2 text-slate-600">{{ etiquetaTipo(c.banco.tipo) }}</td>
                      <td class="px-3 py-2 text-right font-mono text-slate-800">{{ c.banco.monto | number: '1.2-2' }}</td>
                      <td class="px-3 py-2 font-mono text-slate-600">#{{ c.libro.numeroAsiento }}</td>
                      <td class="px-3 py-2 text-slate-700">{{ fecha(c.libro.fecha) }}</td>
                      <td class="px-3 py-2 text-slate-700">{{ c.libro.glosa }}</td>
                    </tr>
                  } @empty {
                    <tr><td colspan="7" class="px-3 py-6 text-center text-sm italic text-slate-500">
                      Ningún movimiento del extracto pudo emparejarse con los asientos de esta cuenta.
                    </td></tr>
                  }
                </tbody>
              </table>
            </div>
          }
          @case ('pendientesBanco') {
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-sm text-slate-600">
                Movimientos del banco sin asiento: posibles cargos o abonos no contabilizados. Entradas
                {{ totalesBanco().creditos | number: '1.2-2' }} · Salidas {{ totalesBanco().debitos | number: '1.2-2' }}.
                @if (revision()) {
                  Guarda la conciliación para preparar un asiento desde un movimiento pendiente.
                } @else {
                  «Crear asiento» abre el libro diario con la línea bancaria precargada para que elijas la contrapartida.
                }
              </p>
              @if (r.pendientesEnBanco.length) {
                <button type="button" (click)="exportar('pendientesBanco')"
                  class="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50">Descargar CSV</button>
              }
            </div>
            <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table class="w-full text-left text-sm">
                <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr><th class="px-3 py-2">Fecha</th><th class="px-3 py-2">Descripción</th><th class="px-3 py-2">Tipo</th><th class="px-3 py-2 text-right">Monto</th><th class="px-3 py-2"></th></tr>
                </thead>
                <tbody>
                  @for (p of pendientesBancoVisibles(); track $index) {
                    <tr class="border-t border-slate-100 hover:bg-slate-50">
                      <td class="px-3 py-2 text-slate-700">{{ fecha(p.fecha) }}</td>
                      <td class="px-3 py-2 text-slate-700">{{ p.descripcion }}</td>
                      <td class="px-3 py-2 text-slate-600">{{ etiquetaTipo(p.tipo) }}</td>
                      <td class="px-3 py-2 text-right font-mono text-slate-800">{{ p.monto | number: '1.2-2' }}</td>
                      <td class="px-3 py-2 text-right">
                        <button type="button" data-testid="crear-asiento" (click)="crearAsiento(p)" [disabled]="!puedeConciliar() || !!revision()"
                          class="rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50">Crear asiento</button>
                      </td>
                    </tr>
                  } @empty {
                    <tr><td colspan="5" class="px-3 py-6 text-center text-sm italic text-slate-500">
                      Todos los movimientos del extracto tienen su asiento.
                    </td></tr>
                  }
                </tbody>
              </table>
            </div>
          }
          @case ('pendientesLibros') {
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="text-sm text-slate-600">
                <p>
                  Asientos sin reflejo en el extracto (cheques no cobrados, depósitos en tránsito, etc.). Entradas
                  {{ totalesLibros().creditos | number: '1.2-2' }} · Salidas {{ totalesLibros().debitos | number: '1.2-2' }}.
                </p>
                @if (!r.verificacionSaldos) {
                  <label class="mt-1 flex items-center gap-2 text-xs text-slate-500">
                    <input type="checkbox" [ngModel]="soloRangoExtracto()" (ngModelChange)="alCambiarRango($event)" />
                    Ocultar movimientos fuera del rango del extracto ± tolerancia
                  </label>
                }
              </div>
              @if (pendientesLibrosVista().length) {
                <button type="button" (click)="exportar('pendientesLibros')"
                  class="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50">Descargar CSV</button>
              }
            </div>
            <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table class="w-full text-left text-sm">
                <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr><th class="px-3 py-2">Fecha</th><th class="px-3 py-2">Asiento</th><th class="px-3 py-2">Glosa</th><th class="px-3 py-2">Tipo</th><th class="px-3 py-2 text-right">Monto</th></tr>
                </thead>
                <tbody>
                  @for (m of pendientesLibrosVisibles(); track m.asientoDetalleId) {
                    <tr class="border-t border-slate-100 hover:bg-slate-50">
                      <td class="px-3 py-2 text-slate-700">{{ fecha(m.fecha) }}</td>
                      <td class="px-3 py-2 font-mono text-slate-600">#{{ m.numeroAsiento }}</td>
                      <td class="px-3 py-2 text-slate-700">{{ m.glosa }}</td>
                      <td class="px-3 py-2 text-slate-600">{{ etiquetaTipo(m.tipo) }}</td>
                      <td class="px-3 py-2 text-right font-mono text-slate-800">{{ m.monto | number: '1.2-2' }}</td>
                    </tr>
                  } @empty {
                    <tr><td colspan="5" class="px-3 py-6 text-center text-sm italic text-slate-500">
                      No hay asientos pendientes de aparecer en el banco dentro de la vista seleccionada.
                    </td></tr>
                  }
                </tbody>
              </table>
            </div>
          }
        }

        @if (hayMas()) {
          <div class="text-center">
            <button type="button" (click)="limite.set(limite() + paso)"
              class="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
              Mostrar {{ paso }} más
            </button>
          </div>
        }
      } @else if (cargando()) {
        <app-esqueleto texto="Conciliando los movimientos…" />
      } @else {
        <div class="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Elige la cuenta, carga el extracto en CSV y presiona <strong>Conciliar</strong>.
        </div>
      }
    </div>
  `,
})
export class ConciliacionComponent {
  private readonly api = inject(ConciliacionService);
  private readonly planCuentasApi = inject(PlanCuentasService);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);

  readonly etiquetaEstado = ETIQUETA_ESTADO;
  readonly columnasMapeo = [
    { clave: 'fecha', etiqueta: 'fecha' },
    { clave: 'descripcion', etiqueta: 'descripción' },
    { clave: 'monto', etiqueta: 'monto' },
    { clave: 'tipo', etiqueta: 'tipo' },
    { clave: 'debito', etiqueta: 'débito (sale)' },
    { clave: 'credito', etiqueta: 'crédito (entra)' },
  ] as const;
  readonly encabezadoCsv = ENCABEZADO_CSV;
  readonly ejemploCsv = `${ENCABEZADO_CSV}\n2026-10-13,Depósito en efectivo,150.00,CREDITO`;
  readonly paso = PASO_LISTA;
  readonly etiquetaTipo = etiquetaTipo;
  readonly fecha = fechaCorta;
  readonly pestanas: { id: Pestana; etiqueta: string }[] = [
    { id: 'conciliados', etiqueta: 'Conciliados' },
    { id: 'pendientesBanco', etiqueta: 'Pendientes en banco' },
    { id: 'pendientesLibros', etiqueta: 'Pendientes en libros' },
  ];

  readonly cuentas = signal<PlanCuenta[]>([]);
  readonly cargandoCuentas = signal(true);
  readonly errorCuentas = signal<string | null>(null);
  readonly cuentaId = signal('');
  readonly fechaDesde = signal('');
  readonly fechaHasta = signal('');
  readonly saldoInicialBanco = signal('');
  readonly saldoFinalBanco = signal('');
  readonly toleranciaDias = signal<number | null>(5);
  readonly todasLasCuentas = signal(false);
  readonly modo = signal<'archivo' | 'pegar'>('archivo');
  readonly csv = signal('');
  readonly nombreArchivo = signal('');
  readonly avisoCodificacion = signal('');
  readonly cargando = signal(false);
  readonly leyendoArchivo = signal(false);
  readonly revision = signal<{ solicitud: SolicitudConciliacion; resultado: ResultadoConciliacion } | null>(null);
  readonly etiquetaColumna = { fecha: 'Fecha', descripcion: 'Descripción', monto: 'Monto', tipo: 'Tipo', debito: 'Débito', credito: 'Crédito' };
  readonly muestraRevision = computed(() => {
    const resultado = this.revision()?.resultado;
    return resultado?.importacion?.muestra ?? [
      ...(resultado?.conciliados.slice(0, 5).map((par) => par.banco) ?? []),
      ...(resultado?.pendientesEnBanco.slice(0, 5) ?? []),
    ].slice(0, 5);
  });
  readonly revisionVigente = computed(() => {
    const anterior = this.revision()?.solicitud;
    if (!anterior) return false;
    const { csv, ...opciones } = this.prepararSolicitud();
    const { csv: csvAnterior, ...opcionesAnteriores } = anterior;
    return csv === csvAnterior && JSON.stringify(opciones) === JSON.stringify(opcionesAnteriores);
  });
  readonly error = signal<string | null>(null);
  readonly exito = signal<string | null>(null);
  readonly resultado = signal<ResultadoConciliacion | null>(null);
  readonly toleranciaUsada = signal(5);

  readonly columnas = signal<Partial<Record<'fecha' | 'descripcion' | 'monto' | 'tipo' | 'debito' | 'credito', string>>>({});
  readonly formatoFecha = signal<FormatoFecha | ''>('');
  readonly montoConSigno = signal(false);
  readonly tieneOpciones = computed(
    () => this.formatoFecha() !== '' || this.montoConSigno() || Object.values(this.columnas()).some((v) => (v ?? '').trim() !== ''),
  );

  readonly historial = signal<ConciliacionGuardada[]>([]);
  readonly cargandoHistorial = signal(false);
  readonly errorHistorial = signal<string | null>(null);
  readonly guardadaId = signal<string | null>(null);
  readonly vistaGuardada = signal<ConciliacionGuardada | null>(null);
  readonly abriendoId = signal<string | null>(null);
  readonly confirmandoEliminarId = signal<string | null>(null);
  readonly eliminandoId = signal<string | null>(null);

  readonly pestana = signal<Pestana>('conciliados');
  readonly limite = signal(PASO_LISTA);
  readonly soloRangoExtracto = signal(true);

  /** Misma regla del servidor: superadmin, CONTADOR o permiso temporal vigente (sin vencer). */
  readonly puedeConciliar = computed(() => puedeEditar(this.auth.usuario(), 'conciliacion.gestionar', this.reloj.ahora()));

  readonly cuentasElegibles = computed(() =>
    this.cuentas()
      .filter((c) => c.activo && c.aceptaMovimiento !== false)
      .filter((c) => this.todasLasCuentas() || (c.tipo === 'ACTIVO' && c.naturaleza === 'DEUDORA'))
      .sort((a, b) => a.codigo.localeCompare(b.codigo, 'es', { numeric: true })),
  );

  private readonly rango = computed(() => {
    const r = this.resultado();
    return r ? rangoExtracto(r) : null;
  });

  readonly pendientesLibrosVista = computed(() => {
    const r = this.resultado();
    if (!r) return [];
    return this.soloRangoExtracto() && !r.verificacionSaldos
      ? libroDentroDelRango(r.pendientesEnLibros, this.rango(), this.toleranciaUsada())
      : r.pendientesEnLibros;
  });

  readonly ocultosPorRango = computed(() => {
    const r = this.resultado();
    return r ? r.pendientesEnLibros.length - this.pendientesLibrosVista().length : 0;
  });

  readonly totalesExtracto = computed(() => {
    const r = this.resultado();
    if (!r) return { creditos: 0, debitos: 0, cantidad: 0 };
    return totalesPorTipo([
      ...r.conciliados.map((c) => c.banco),
      ...r.pendientesEnBanco,
    ]);
  });

  readonly totalesConciliados = computed(() =>
    totalesPorTipo(this.resultado()?.conciliados.map((c) => c.banco) ?? []),
  );

  readonly totalesBanco = computed(() => totalesPorTipo(this.resultado()?.pendientesEnBanco ?? []));
  readonly totalesLibros = computed(() => totalesPorTipo(this.pendientesLibrosVista()));
  readonly conciliadosVisibles = computed(() => (this.resultado()?.conciliados ?? []).slice(0, this.limite()));
  readonly pendientesBancoVisibles = computed(() => (this.resultado()?.pendientesEnBanco ?? []).slice(0, this.limite()));
  readonly pendientesLibrosVisibles = computed(() => this.pendientesLibrosVista().slice(0, this.limite()));
  readonly hayMas = computed(() => this.cantidad(this.pestana()) > this.limite());

  constructor() {
    this.cargarHistorial();
    this.planCuentasApi
      .listar()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (cs) => {
          this.cuentas.set(cs);
          this.cargandoCuentas.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.errorCuentas.set(mensajeError(err, 'No se pudo cargar el plan de cuentas'));
          this.cargandoCuentas.set(false);
        },
      });
  }

  cambiarColumna(clave: 'fecha' | 'descripcion' | 'monto' | 'tipo' | 'debito' | 'credito', valor: string): void {
    this.columnas.update((c) => ({ ...c, [clave]: valor }));
  }

  cargarHistorial(): void {
    if (!this.puedeConciliar()) return;
    this.cargandoHistorial.set(true);
    this.errorHistorial.set(null);
    this.api
      .listarHistorial()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (h) => {
          this.historial.set(h);
          this.cargandoHistorial.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.errorHistorial.set(mensajeError(err, 'No se pudo cargar el historial'));
          this.cargandoHistorial.set(false);
        },
      });
  }

  /** Abre una conciliación guardada: muestra exactamente el resultado almacenado. */
  abrir(h: ConciliacionGuardada): void {
    if (this.abriendoId() || this.cargando()) return;
    this.revision.set(null);
    this.abriendoId.set(h.id);
    this.error.set(null);
    this.api
      .obtenerHistorial(h.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (d) => {
          this.resultado.set(d.resultado);
          this.toleranciaUsada.set(d.toleranciaDias);
          this.cuentaId.set(d.cuentaId);
          this.guardadaId.set(d.id);
          this.vistaGuardada.set(d);
          this.pestana.set('conciliados');
          this.limite.set(PASO_LISTA);
          this.abriendoId.set(null);
        },
        error: (err: HttpErrorResponse) => {
          this.error.set(mensajeError(err, 'No se pudo abrir la conciliación'));
          this.abriendoId.set(null);
          if (err.status === 404) this.cargarHistorial();
        },
      });
  }

  eliminar(h: ConciliacionGuardada): void {
    if (this.eliminandoId()) return;
    this.eliminandoId.set(h.id);
    this.api
      .eliminarHistorial(h.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.historial.update((l) => l.filter((x) => x.id !== h.id));
          if (this.guardadaId() === h.id) this.limpiarResultado();
          this.confirmandoEliminarId.set(null);
          this.eliminandoId.set(null);
          this.exito.set('Conciliación eliminada del historial. Los asientos no se modificaron.');
        },
        error: (err: HttpErrorResponse) => {
          this.error.set(mensajeError(err, 'No se pudo eliminar la conciliación'));
          this.confirmandoEliminarId.set(null);
          this.eliminandoId.set(null);
          if (err.status === 404) this.cargarHistorial();
        },
      });
  }

  /** Abre el libro diario con el movimiento precargado; no crea el asiento automáticamente. */
  crearAsiento(p: TransaccionBancaria): void {
    const r = this.resultado();
    if (!r || this.revision() || !this.puedeConciliar()) return;
    void this.router.navigate(['/libro-diario'], {
      state: {
        prefillAsientoBanco: {
          cuentaId: r.cuentaId,
          fecha: p.fecha.split('T')[0],
          descripcion: p.descripcion,
          monto: p.monto,
          tipo: p.tipo,
          ...(this.guardadaId() ? { conciliacionId: this.guardadaId() } : {}),
        },
      },
    });
  }

  private limpiarResultado(): void {
    this.revision.set(null);
    this.resultado.set(null);
    this.guardadaId.set(null);
    this.vistaGuardada.set(null);
  }

  cantidad(p: Pestana): number {
    const r = this.resultado();
    if (!r) return 0;
    if (p === 'conciliados') return r.conciliados.length;
    if (p === 'pendientesBanco') return r.pendientesEnBanco.length;
    return this.pendientesLibrosVista().length;
  }

  elegirPestana(p: Pestana): void {
    this.pestana.set(p);
    this.limite.set(PASO_LISTA);
  }

  alCambiarRango(valor: boolean): void {
    this.soloRangoExtracto.set(valor);
    this.limite.set(PASO_LISTA);
  }

  async alElegirArchivo(evento: Event): Promise<void> {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files?.[0];
    this.avisoCodificacion.set('');
    this.limpiarResultado();
    if (!archivo) {
      this.csv.set('');
      this.nombreArchivo.set('');
      return;
    }
    if (archivo.size > MAX_BYTES_CSV) {
      this.csv.set('');
      this.nombreArchivo.set('');
      input.value = '';
      this.error.set('El archivo supera el máximo de 1 MiB.');
      return;
    }
    this.leyendoArchivo.set(true);
    try {
      const { texto, codificacion } = decodificarCsv(await archivo.arrayBuffer());
      this.csv.set(texto);
      this.nombreArchivo.set(archivo.name);
      this.error.set(null);
      if (codificacion === 'windows-1252') {
        this.avisoCodificacion.set('no era UTF-8: se leyó como Windows-1252');
      }
    } catch {
      this.csv.set('');
      this.nombreArchivo.set('');
      this.error.set('No se pudo leer el archivo.');
    } finally {
      this.leyendoArchivo.set(false);
    }
  }

  private prepararSolicitud(): SolicitudConciliacion {
    const fechaDesde = this.fechaDesde();
    const fechaHasta = this.fechaHasta();
    const saldoInicialBanco = this.saldoInicialBanco().trim().replace(',', '.');
    const saldoFinalBanco = this.saldoFinalBanco().trim().replace(',', '.');
    const verificar = !!(fechaDesde || fechaHasta || saldoInicialBanco || saldoFinalBanco);
    const mapeo = construirMapeo({
      formatoFecha: this.formatoFecha(),
      montoConSigno: this.montoConSigno(),
      columnas: this.columnas(),
    });
    return {
      cuentaId: this.cuentaId(), csv: this.csv(), toleranciaDias: this.toleranciaDias() ?? undefined,
      ...(verificar && { fechaDesde, fechaHasta, saldoInicialBanco, saldoFinalBanco }),
      ...(mapeo && { mapeo }),
    };
  }

  conciliar(): void {
    if (this.cargando() || this.leyendoArchivo() || this.abriendoId() || !this.puedeConciliar()) return;
    this.limpiarResultado();
    this.exito.set(null);
    if (!this.cuentaId()) {
      this.error.set('Selecciona la cuenta de banco.');
      return;
    }
    const errTol = validarTolerancia(this.toleranciaDias());
    if (errTol) {
      this.error.set(errTol);
      return;
    }
    const errCsv = validarCsvPrevio(this.csv());
    if (errCsv) {
      this.error.set(errCsv);
      return;
    }

    const solicitud = this.prepararSolicitud();
    const { fechaDesde, fechaHasta, saldoInicialBanco, saldoFinalBanco } = solicitud;
    const importe = /^-?\d{1,16}(?:\.\d{1,2})?$/;
    if (fechaDesde !== undefined && (!fechaDesde || !fechaHasta || fechaDesde > fechaHasta ||
        !importe.test(saldoInicialBanco ?? '') || !importe.test(saldoFinalBanco ?? ''))) {
      this.error.set('Completa las fechas del período y los dos saldos del banco con hasta dos decimales.');
      return;
    }
    this.enviarConciliacion(solicitud, false);
  }

  guardarRevision(): void {
    const revision = this.revision();
    if (!revision || !this.revisionVigente() || this.cargando() || !this.puedeConciliar()) return;
    this.enviarConciliacion(revision.solicitud, true);
  }

  private enviarConciliacion(solicitud: SolicitudConciliacion, guardar: boolean): void {
    this.cargando.set(true);
    this.error.set(null);
    this.exito.set(null);
    this.api.conciliar({ ...solicitud, guardar })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.resultado.set(r);
          this.toleranciaUsada.set(solicitud.toleranciaDias ?? 5);
          this.revision.set(guardar ? null : { solicitud, resultado: r });
          this.guardadaId.set(r.conciliacionId ?? null);
          this.vistaGuardada.set(null);
          this.pestana.set('conciliados');
          this.limite.set(PASO_LISTA);
          this.cargando.set(false);
          if (r.conciliacionId) this.exito.set('Conciliación guardada en el historial.');
          if (guardar) this.cargarHistorial();
        },
        error: (err: HttpErrorResponse) => {
          this.error.set(mensajeError(err));
          this.cargando.set(false);
        },
      });
  }

  importeCentavos(centavos: string): string {
    const negativo = centavos.startsWith('-');
    const digitos = (negativo ? centavos.slice(1) : centavos).padStart(3, '0');
    return `${negativo ? '-' : ''}${digitos.slice(0, -2)},${digitos.slice(-2)}`;
  }

  nuevaConciliacion(): void {
    if (this.cargando()) return;
    this.limpiarResultado();
    this.csv.set('');
    this.nombreArchivo.set('');
    this.avisoCodificacion.set('');
    this.fechaDesde.set('');
    this.fechaHasta.set('');
    this.saldoInicialBanco.set('');
    this.saldoFinalBanco.set('');
    this.error.set(null);
    this.exito.set(null);
  }

  descargarPlantilla(): void {
    this.api.descargarCsv(
      construirCsv(
        ['fecha', 'descripcion', 'monto', 'tipo'],
        [['2026-10-13', 'Depósito en efectivo', '150.00', 'CREDITO']],
      ),
      'plantilla-extracto.csv',
    );
  }

  exportar(cual: Pestana): void {
    const r = this.resultado();
    if (!r) return;

    if (cual === 'conciliados') {
      this.api.descargarCsv(
        construirCsv(
          ['fecha_banco', 'descripcion', 'tipo', 'monto', 'asiento', 'fecha_libro', 'glosa'],
          r.conciliados.map((c) => [
            fechaCorta(c.banco.fecha),
            c.banco.descripcion,
            c.banco.tipo,
            c.banco.monto.toFixed(2),
            c.libro.numeroAsiento,
            fechaCorta(c.libro.fecha),
            c.libro.glosa,
          ]),
        ),
        'conciliados.csv',
      );
    } else if (cual === 'pendientesBanco') {
      this.api.descargarCsv(
        construirCsv(
          ['fecha', 'descripcion', 'tipo', 'monto'],
          r.pendientesEnBanco.map((p) => [fechaCorta(p.fecha), p.descripcion, p.tipo, p.monto.toFixed(2)]),
        ),
        'pendientes-en-banco.csv',
      );
    } else {
      this.api.descargarCsv(
        construirCsv(
          ['fecha', 'asiento', 'glosa', 'tipo', 'monto'],
          this.pendientesLibrosVista().map((m) => [
            fechaCorta(m.fecha),
            m.numeroAsiento,
            m.glosa,
            m.tipo,
            m.monto.toFixed(2),
          ]),
        ),
        'pendientes-en-libros.csv',
      );
    }
  }
}
