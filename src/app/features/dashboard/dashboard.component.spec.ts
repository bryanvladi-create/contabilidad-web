import { of, throwError } from 'rxjs';
import { ReportesService } from '../reportes/reportes.service';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth.service';
import { DashboardComponent, mesesDelRango } from './dashboard.component';
import { EmpresaService } from './empresa.service';

it('orienta al superadmin sin empresa activa y evita consultar el resumen sin empresa', () => {
  const obtenerMia = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: { usuario: signal({ empresaId: null, nombreCompleto: 'QA' }), esSuperadmin: () => true } },
      { provide: EmpresaService, useValue: { obtenerMia } },
      { provide: ReportesService, useValue: {} },
    ],
  });

  const fixture = TestBed.createComponent(DashboardComponent);
  fixture.detectChanges();

  expect(obtenerMia).not.toHaveBeenCalled();
  expect(fixture.nativeElement.textContent).toContain('Selecciona una empresa');
  expect(fixture.nativeElement.textContent).toContain('Administrar empresas');
});

it('recorta los meses a los límites del rango y mantiene como máximo doce', () => {
  const meses = mesesDelRango({ desde: '2024-01-01', hasta: '2026-03-12' });
  expect(meses.length).toBe(12);
  expect(meses[0].desde).toBe('2025-04-01');
  expect(meses.at(-1)).toEqual({ desde: '2026-03-01', hasta: '2026-03-12' });
  expect(mesesDelRango({ desde: '2024-02-20', hasta: '2024-03-02' })).toEqual([
    { desde: '2024-02-20', hasta: '2024-02-29' },
    { desde: '2024-03-01', hasta: '2024-03-02' },
  ]);
});

it('usa el gasto total de la API y conserva los meses fallidos como huecos', () => {
  const estadoResultados = vi.fn((desde: string, hasta: string) => {
    if (desde === '2026-02-01') return throwError(() => new Error('Sin respuesta'));
    return of({
      desde, hasta, ingresos: { total: 140, categorias: [] }, gastos: { total: 15, categorias: [] },
      costoVenta: { total: 25, categorias: [] }, totalGastos: 40, utilidadNeta: 100,
    });
  });
  TestBed.configureTestingModule({ providers: [
    provideRouter([]),
    { provide: AuthService, useValue: { usuario: signal({ empresaId: 'demo', nombreCompleto: 'QA' }) } },
    { provide: EmpresaService, useValue: { obtenerMia: () => of(null) } },
    { provide: ReportesService, useValue: {
      estadoResultados, balanceGeneral: (corteAl: string) => of({ corteAl, cuadra: true,
        activo: { total: 200 }, pasivo: { total: 50 }, patrimonio: { total: 150 } }),
    } },
  ] });
  const f = TestBed.createComponent(DashboardComponent);
  const c = f.componentInstance;
  c.desde = '2026-01-01';
  c.hasta = '2026-03-12';
  c.consultar();
  c.cargarSerie(false);
  f.detectChanges();

  expect(c.indicadores().find((kpi) => kpi.nombre === 'Gastos totales')?.valor).toBe(40);
  expect(c.serieIngresosGastos().map((fila) => fila.valores)).toEqual([[140, 40], [null, null], [140, 40]]);
  expect(c.serieResultado().map((fila) => fila.valores)).toEqual([[100], [null], [100]]);
});
