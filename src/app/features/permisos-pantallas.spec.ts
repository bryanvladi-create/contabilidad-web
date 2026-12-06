import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { authInterceptor } from '../core/auth.interceptor';
import { AsientosComponent } from './asientos/asientos.component';
import { ClientesComponent } from './clientes/clientes.component';
import { ConciliacionComponent } from './conciliacion/conciliacion.component';
import { NotasPeriodoComponent } from './notas-periodo/notas-periodo.component';
import { PeriodosComponent } from './periodos/periodos.component';
import { PlanCuentasComponent } from './plan-cuentas/plan-cuentas.component';
import { ProveedoresComponent } from './proveedores/proveedores.component';

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (segundos: number) =>
  `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + segundos })}.firma`;

type Temporal = 'ninguno' | 'vigente' | 'vencido';
interface Perfil { rol: string | null; superadmin?: boolean; temporal?: Temporal; minutos?: number }

function sembrarSesion(p: Perfil) {
  const minuto = 60_000;
  const permisosExtra =
    p.temporal === 'vigente' ? { vigente: true, expiraEn: new Date(Date.now() + (p.minutos ?? 30) * minuto).toISOString() }
    : p.temporal === 'vencido' ? { vigente: true, expiraEn: new Date(Date.now() - minuto).toISOString() }
    : { vigente: false, expiraEn: null };
  sessionStorage.setItem('cg_token', jwt(3600));
  sessionStorage.setItem('cg_usuario', JSON.stringify({
    id: 'u1', email: 'x@example.test', nombreCompleto: 'X', esSuperadmin: p.superadmin === true, rol: p.rol, empresaId: 'e1', permisosExtra,
  }));
  sessionStorage.setItem('cg_empresas', '[]');
}

function montar<T>(componente: Type<T>, perfil: Perfil): ComponentFixture<T> {
  sembrarSesion(perfil);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([])],
  });
  const f = TestBed.createComponent(componente);
  f.detectChanges();
  return f;
}

/** Perfiles que se prueban en cada pantalla. */
const PERFILES: Record<string, Perfil> = {
  ADMIN: { rol: 'ADMIN' },
  CONTADOR: { rol: 'CONTADOR' },
  AUDITOR: { rol: 'AUDITOR' },
  AUDITOR_INTERNO: { rol: 'AUDITOR_INTERNO' },
  AUDITOR_EXTERNO: { rol: 'AUDITOR_EXTERNO' },
  LECTURA: { rol: 'LECTURA' },
  'LECTURA + temporal vigente': { rol: 'LECTURA', temporal: 'vigente' },
  'AUDITOR + temporal vigente': { rol: 'AUDITOR', temporal: 'vigente' },
  'LECTURA + temporal vencido': { rol: 'LECTURA', temporal: 'vencido' },
  SUPERADMIN: { rol: null, superadmin: true },
};
const nombres = Object.keys(PERFILES);
const S = true;
const N = false;
//                               ADM CON AUD INT EXT LEC L+T A+T L+V SUP
const CREAR_CONTADOR = /*      */ [N, S, N, N, N, N, S, S, N, S];

describe('Acciones por rol y permiso temporal en cada pantalla', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  const casos: Array<{ pantalla: string; clase: Type<unknown>; lee: (c: any) => boolean; esperado: boolean[]; formulario?: boolean }> = [
    { pantalla: 'Clientes (crear, editar, eliminar)', clase: ClientesComponent, lee: (c) => c.puedeCrear(), esperado: CREAR_CONTADOR, formulario: true },
    { pantalla: 'Proveedores (crear, editar, eliminar)', clase: ProveedoresComponent, lee: (c) => c.puedeCrear(), esperado: CREAR_CONTADOR, formulario: true },
    { pantalla: 'Plan de cuentas (crear, editar)', clase: PlanCuentasComponent, lee: (c) => c.puedeCrear(), esperado: CREAR_CONTADOR, formulario: true },
    { pantalla: 'Períodos · cerrar', clase: PeriodosComponent, lee: (c) => c.puedeCerrar(), esperado: CREAR_CONTADOR },
    { pantalla: 'Períodos · reabrir (solo SUPERADMIN)', clase: PeriodosComponent, lee: (c) => c.puedeReabrir(), esperado: [N, N, N, N, N, N, N, N, N, S] },
    { pantalla: 'Asientos · crear', clase: AsientosComponent, lee: (c) => c.puedeCrear(), esperado: CREAR_CONTADOR },
    { pantalla: 'Asientos · anular (reemplazar)', clase: AsientosComponent, lee: (c) => c.puedeReemplazar(), esperado: CREAR_CONTADOR },
    { pantalla: 'Asientos · confirmar, editar y eliminar borradores', clase: AsientosComponent, lee: (c) => c.puedeConfirmarEliminar(), esperado: [S, S, N, N, N, N, S, S, N, S] },
    { pantalla: 'Asientos · notas de auditoría y revisión', clase: AsientosComponent, lee: (c) => c.puedeEscribirNotas(), esperado: [N, N, S, S, S, N, N, S, N, S] },
    { pantalla: 'Conciliación bancaria', clase: ConciliacionComponent, lee: (c) => c.puedeConciliar(), esperado: CREAR_CONTADOR },
    { pantalla: 'Notas por período · escribir', clase: NotasPeriodoComponent, lee: (c) => c.puedeEscribir(), esperado: [S, S, S, S, S, N, S, S, N, S] },
  ];

  describe.each(casos)('$pantalla', ({ clase, lee, esperado, formulario }) => {
    it.each(nombres.map((n, i) => [n, esperado[i]] as const))('%s → acción habilitada: %s', (nombre, habilitada) => {
      const f = montar(clase, PERFILES[nombre]);
      expect(lee(f.componentInstance)).toBe(habilitada);
      if (formulario) {
        // El formulario de alta/edición solo se dibuja si la acción está habilitada.
        expect((f.nativeElement as HTMLElement).querySelector('form') !== null).toBe(habilitada);
      }
    });
  });

  describe('Conciliación: aviso visible cuando no puede conciliar', () => {
    it('sin permiso se muestra el aviso; con permiso vigente o CONTADOR no', () => {
      const aviso = (p: Perfil) => ((montar(ConciliacionComponent, p).nativeElement as HTMLElement).textContent ?? '').includes('Tu rol no permite conciliar');
      expect(aviso({ rol: 'LECTURA' })).toBe(true);
      expect(aviso({ rol: 'ADMIN' })).toBe(true);
      expect(aviso({ rol: 'LECTURA', temporal: 'vencido' })).toBe(true);
      expect(aviso({ rol: 'CONTADOR' })).toBe(false);
      expect(aviso({ rol: 'LECTURA', temporal: 'vigente' })).toBe(false);
    });
  });

  describe('El permiso temporal vence en pantalla sin recargar ni cambiar de ruta', () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] }));
    afterEach(() => vi.useRealTimers());

    it('Clientes: con 20 s de vigencia, el formulario desaparece tras el siguiente refresco del reloj', () => {
      // Las pruebas de este bloque no dependen de la hora real: se fija el reloj antes de crear la sesión y la pantalla.
      vi.setSystemTime(new Date('2026-11-01T12:00:00Z'));
      sessionStorage.setItem('cg_token', jwt(3600));
      sessionStorage.setItem('cg_usuario', JSON.stringify({
        id: 'u1', email: 'x@example.test', nombreCompleto: 'X', esSuperadmin: false, rol: 'LECTURA', empresaId: 'e1',
        permisosExtra: { vigente: true, expiraEn: '2026-11-01T12:00:20Z' },
      }));
      sessionStorage.setItem('cg_empresas', '[]');
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
      const f = TestBed.createComponent(ClientesComponent);
      f.detectChanges();
      expect(f.componentInstance.puedeCrear()).toBe(true);
      expect((f.nativeElement as HTMLElement).querySelector('form')).not.toBeNull();

      vi.advanceTimersByTime(15_000); // 12:00:15 → aún vigente
      f.detectChanges();
      expect(f.componentInstance.puedeCrear()).toBe(true);

      vi.advanceTimersByTime(15_000); // 12:00:30 → ya venció
      f.detectChanges();
      expect(f.componentInstance.puedeCrear()).toBe(false);
      expect((f.nativeElement as HTMLElement).querySelector('form')).toBeNull();
    });
  });
});
