import { PlanCuenta, TipoCuenta } from '../plan-cuentas/plan-cuentas.service';

interface ReglaCuenta {
  tipo: TipoCuenta;
  nombres: readonly string[];
  codigoBase?: string;
  admiteCuentaGeneral?: boolean;
}

const reglas = {
  remuneracion: {
    tipo: 'GASTO', codigoBase: '5.02.01.01',
    nombres: ['sueldos salarios y demas remuneraciones', 'sueldos y salarios', 'gasto de remuneraciones'],
  },
  beneficios: {
    tipo: 'GASTO', codigoBase: '5.02.01.03',
    nombres: ['beneficios sociales e indemnizaciones', 'beneficios sociales', 'gasto por beneficios sociales'],
  },
  gastoPatronal: {
    tipo: 'GASTO', codigoBase: '5.02.01.02',
    nombres: ['aportes a la seguridad social', 'aporte patronal', 'aporte patronal iess', 'gasto por aporte patronal'],
  },
  iessPorPagar: {
    tipo: 'PASIVO', codigoBase: '2.01.03.02',
    nombres: ['con el iess', 'iess por pagar', 'aportes al iess por pagar', 'aportes a la seguridad social por pagar'],
  },
  rentaPorPagar: {
    tipo: 'PASIVO', codigoBase: '2.01.04.01',
    nombres: ['retenciones de renta emitidas por pagar al sri', 'retenciones de renta por pagar',
      'retencion de renta por pagar', 'retencion de impuesto a la renta por pagar'],
  },
  descuentosPorPagar: {
    tipo: 'PASIVO', admiteCuentaGeneral: true,
    nombres: ['otros descuentos por pagar', 'descuentos de nomina por pagar'],
  },
  sueldosPorPagar: {
    tipo: 'PASIVO', admiteCuentaGeneral: true,
    nombres: ['sueldos por pagar', 'sueldos y salarios por pagar', 'remuneraciones por pagar', 'nomina por pagar'],
  },
} satisfies Record<string, ReglaCuenta>;

export type ClaveCuentaRol = keyof typeof reglas;

export interface SugerenciaCuentaRol {
  cuentaId: string;
  general: boolean;
}

function normalizar(nombre: string): string {
  return nombre.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function sugerirCuentasRol(catalogo: readonly PlanCuenta[]): Partial<Record<ClaveCuentaRol, SugerenciaCuentaRol>> {
  const activas = catalogo.filter(cuenta => cuenta.activo && cuenta.aceptaMovimiento)
    .map(cuenta => ({ ...cuenta, nombreNormalizado: normalizar(cuenta.nombre) }));
  const cuentaGeneral = activas.find(cuenta => cuenta.tipo === 'PASIVO' && cuenta.codigo === '2.01.01.03' &&
    cuenta.nombreNormalizado === 'otras cuentas por pagar');
  const sugerencias: Partial<Record<ClaveCuentaRol, SugerenciaCuentaRol>> = {};

  for (const clave of Object.keys(reglas) as ClaveCuentaRol[]) {
    const regla: ReglaCuenta = reglas[clave];
    const candidatas = activas.filter(cuenta => cuenta.tipo === regla.tipo && regla.nombres.includes(cuenta.nombreNormalizado));
    const cuenta = candidatas.find(candidata => candidata.codigo === regla.codigoBase) ??
      (candidatas.length === 1 ? candidatas[0] : undefined);
    if (cuenta) sugerencias[clave] = { cuentaId: cuenta.id, general: false };
    else if (candidatas.length === 0 && regla.admiteCuentaGeneral && cuentaGeneral) {
      sugerencias[clave] = { cuentaId: cuentaGeneral.id, general: true };
    }
  }
  return sugerencias;
}
