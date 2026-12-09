import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth.service';
import { BalanceComprobacionComponent } from '../balance-comprobacion/balance-comprobacion.component';
import { BalanceComprobacion, BalanceComprobacionService } from '../balance-comprobacion/balance-comprobacion.service';
import { LibroMayorComponent } from '../libro-mayor/libro-mayor.component';
import { LibroMayor, LibroMayorService } from '../libro-mayor/libro-mayor.service';
import { PlanCuentasService } from '../plan-cuentas/plan-cuentas.service';
import { ReportesComponent } from './reportes.component';
import { BalanceGeneral, ReportesService } from './reportes.service';

const desde = '2026-01-01';
const hasta = '2026-05-31';
const hastaNueva = '2026-06-30';

it('exporta la cuenta y las fechas del Libro Mayor que está en pantalla', () => {
  const original = { cuentaId: 'caja', desde, hasta, centroCosto: 'Matriz' };
  const r = { cuenta: { id: 'caja' }, desde, hasta, centroCosto: 'Matriz' } as LibroMayor;
  const descargar = vi.fn();
  const exportarPdf = vi.fn(() => of(new Blob()));
  TestBed.configureTestingModule({
    providers: [
      { provide: LibroMayorService, useValue: { consultar: () => of(r), exportarPdf, descargar } },
      { provide: PlanCuentasService, useValue: { listar: () => of([]) } },
      { provide: ReportesService, useValue: { centrosCosto: () => of([]) } },
    ],
  });
  const componente = TestBed.createComponent(LibroMayorComponent).componentInstance;
  Object.assign(componente, original);
  componente.consultar();
  Object.assign(componente, { cuentaId: 'bancos', hasta: hastaNueva, centroCosto: '' });
  componente.exportar('pdf');

  expect(exportarPdf).toHaveBeenCalledWith(original);
  expect(descargar).toHaveBeenCalledWith(expect.any(Blob), `libro-mayor-${desde}_${hasta}.pdf`);
});

it('exporta el Balance de Comprobación con el criterio de cierre consultado', () => {
  const r = { desde, hasta, centroCosto: null, incluyeCierre: false } as BalanceComprobacion;
  const descargar = vi.fn();
  const exportarExcel = vi.fn(() => of(new Blob()));
  TestBed.configureTestingModule({
    providers: [
      { provide: BalanceComprobacionService, useValue: { consultar: () => of(r), exportarExcel, descargar } },
      { provide: ReportesService, useValue: { centrosCosto: () => of([]) } },
    ],
  });
  const componente = TestBed.createComponent(BalanceComprobacionComponent).componentInstance;
  Object.assign(componente, { desde, hasta, incluirCierre: false });
  componente.consultar();
  Object.assign(componente, { hasta: hastaNueva, incluirCierre: true });
  componente.exportar('xlsx');

  expect(exportarExcel).toHaveBeenCalledWith({ desde, hasta, centroCosto: null, incluirCierre: false });
  expect(descargar).toHaveBeenCalledWith(expect.any(Blob), `balance-comprobacion-${desde}_${hasta}.xlsx`);
});

it('descarta una consulta anterior y exporta el balance visible aunque se cambie el filtro', () => {
  const anterior = new Subject<BalanceGeneral>();
  const actual = new Subject<BalanceGeneral>();
  const balanceGeneral = vi.fn().mockReturnValueOnce(anterior).mockReturnValueOnce(actual);
  const descargarBalanceGeneralPdf = vi.fn(() => of(undefined));
  TestBed.configureTestingModule({
    providers: [
      {
        provide: ReportesService,
        useValue: {
          balanceGeneral, descargarBalanceGeneralPdf,
          estadoResultados: () => of(null), saldoTerceros: () => of(null),
        },
      },
      { provide: AuthService, useValue: { empresaCambiando$: new Subject<void>() } },
    ],
  });
  const componente = TestBed.createComponent(ReportesComponent).componentInstance;
  componente.exportarBalancePdf();
  expect(descargarBalanceGeneralPdf).not.toHaveBeenCalled();

  componente.hastaBalance.set(hasta);
  componente.cargarBalance();
  actual.next({ corteAl: hasta, comparativo: null } as BalanceGeneral);
  actual.complete();
  anterior.next({ corteAl: desde, comparativo: null } as BalanceGeneral);
  expect(componente.balance()?.corteAl).toBe(hasta);

  componente.hastaBalance.set(hastaNueva);
  componente.exportarBalancePdf();
  expect(descargarBalanceGeneralPdf).toHaveBeenCalledWith(hasta, false);
});

it('consulta el arrastre y exporta el ejercicio mostrado por la ruta del estado inicial', () => {
  const inicial = { corteAl: '2027-01-01', arrastre: { fechaCierre: '2026-12-31' }, comparativo: null } as BalanceGeneral;
  const estadoInicial = vi.fn(() => of(inicial));
  const descargarEstadoInicial = vi.fn(() => of(undefined));
  const descargarBalanceGeneralPdf = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: ReportesService, useValue: {
        balanceGeneral: () => of(null), estadoInicial, descargarEstadoInicial, descargarBalanceGeneralPdf,
        estadoResultados: () => of(null), saldoTerceros: () => of(null),
      } },
      { provide: AuthService, useValue: { empresaCambiando$: new Subject<void>() } },
    ],
  });
  const componente = TestBed.createComponent(ReportesComponent).componentInstance;
  componente.cambiarTab('inicial');
  expect(estadoInicial).toHaveBeenCalledWith(null);
  componente.anioInicial.set(2027);
  componente.cargarBalance();
  expect(estadoInicial).toHaveBeenLastCalledWith(2027);
  expect(componente.balance()).toEqual(inicial);
  componente.anioInicial.set(2026);
  componente.exportarBalancePdf();
  componente.exportarBalanceExcel();
  expect(descargarEstadoInicial.mock.calls).toEqual([['pdf', 2027], ['xlsx', 2027]]);
  expect(descargarBalanceGeneralPdf).not.toHaveBeenCalled();
});
