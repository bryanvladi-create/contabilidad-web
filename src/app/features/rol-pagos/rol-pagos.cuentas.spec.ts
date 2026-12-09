import { describe, expect, it } from 'vitest';
import { PlanCuenta } from '../plan-cuentas/plan-cuentas.service';
import { sugerirCuentasRol } from './rol-pagos.cuentas';

function cuenta(codigo: string, nombre: string, tipo: PlanCuenta['tipo'], extra?: Partial<PlanCuenta>): PlanCuenta {
  return {
    id: codigo, empresaId: 'demo', codigo, nombre, tipo, naturaleza: tipo === 'GASTO' ? 'DEUDORA' : 'ACREEDORA',
    nivel: 4, cuentaPadreId: null, aceptaMovimiento: true, activo: true, tipoCuentaReporte: null,
    tieneAsientos: false, ...extra,
  };
}

describe('Sugerencias contables del rol de pagos', () => {
  it('identifica cuentas del catálogo base y señala la contrapartida general', () => {
    const s = sugerirCuentasRol([
      cuenta('5.02.01.01', 'Sueldos, salarios y demás remuneraciones', 'GASTO'),
      cuenta('5.02.02.01', 'Sueldos, salarios y demás remuneraciones', 'GASTO'),
      cuenta('5.02.01.03', 'Beneficios sociales e indemnizaciones', 'GASTO'),
      cuenta('5.02.01.02', 'Aportes a la seguridad social', 'GASTO'),
      cuenta('2.01.03.02', 'Con el IESS', 'PASIVO'),
      cuenta('2.01.04.01', 'Retenciones de Renta emitidas por pagar al SRI', 'PASIVO'),
      cuenta('2.01.01.03', 'Otras cuentas por pagar', 'PASIVO'),
    ]);
    expect(s).toEqual({
      remuneracion: { cuentaId: '5.02.01.01', general: false },
      beneficios: { cuentaId: '5.02.01.03', general: false },
      gastoPatronal: { cuentaId: '5.02.01.02', general: false },
      iessPorPagar: { cuentaId: '2.01.03.02', general: false },
      rentaPorPagar: { cuentaId: '2.01.04.01', general: false },
      descuentosPorPagar: { cuentaId: '2.01.01.03', general: true },
      sueldosPorPagar: { cuentaId: '2.01.01.03', general: true },
    });
  });

  it('prefiere la cuenta específica con un código propio y descarta cuentas incompatibles', () => {
    const s = sugerirCuentasRol([
      cuenta('2.01.01.03', 'Otras cuentas por pagar', 'PASIVO'),
      cuenta('2.99.01', 'Nómina por pagar', 'PASIVO'),
      cuenta('2.99.02', 'IESS por pagar', 'PASIVO', { activo: false }),
      cuenta('2.99.03', 'IESS por pagar', 'PASIVO', { aceptaMovimiento: false }),
      cuenta('2.99.04', 'IESS por pagar', 'ACTIVO'),
      cuenta('5.02.01.01', 'Publicidad', 'GASTO'),
    ]);
    expect(s.sueldosPorPagar).toEqual({ cuentaId: '2.99.01', general: false });
    expect(s.iessPorPagar).toBeUndefined();
    expect(s.remuneracion).toBeUndefined();
  });

  it('deja sin sugerencia las cuentas específicas ambiguas', () => {
    const s = sugerirCuentasRol([
      cuenta('2.99.01', 'Nómina por pagar', 'PASIVO'),
      cuenta('2.99.02', 'Sueldos por pagar', 'PASIVO'),
      cuenta('2.01.01.03', 'Otras cuentas por pagar', 'PASIVO'),
    ]);
    expect(s.sueldosPorPagar).toBeUndefined();
  });
});
