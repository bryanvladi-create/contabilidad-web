import type { PlanCuenta } from '../plan-cuentas/plan-cuentas.service';
import type { TipoOperacion } from './asientos.service';

export type GuiaEspecial = '' | 'COMISION' | 'COBRO' | 'DEPRECIACION' | 'PROVISION' | 'RESERVA';
type GuiaAsiento = Exclude<GuiaEspecial, ''> | 'COMPRA' | 'VENTA';
type Lado = 'debe' | 'haber';

interface OpcionesCuenta {
  sugeridas: PlanCuenta[];
  otras: PlanCuenta[];
}

const indicaciones: Record<GuiaAsiento, Record<Lado, string>> = {
  COMISION: { debe: 'Comisiones bancarias', haber: 'Bancos' },
  COBRO: { debe: 'Bancos', haber: 'Cuentas por cobrar' },
  DEPRECIACION: { debe: 'Gasto por depreciación', haber: 'Depreciación acumulada del activo' },
  PROVISION: { debe: 'Gasto que se reconoce en el período', haber: 'Pasivo o provisión correspondiente' },
  RESERVA: { debe: 'Utilidad del ejercicio o ganancias acumuladas', haber: 'Reserva legal del patrimonio, según la aplicación aprobada' },
  COMPRA: { debe: 'Gasto, inventario o activo e IVA crédito fiscal si aplica', haber: 'Bancos, caja o proveedores' },
  VENTA: { debe: 'Bancos, caja o cuentas por cobrar', haber: 'Ingresos e IVA por pagar si aplica' },
};

function nombreNormalizado(cuenta: PlanCuenta): string {
  return cuenta.nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function esBanco(cuenta: PlanCuenta): boolean {
  return cuenta.tipo === 'ACTIVO' && cuenta.naturaleza === 'DEUDORA' &&
    /\b(?:bancos?|cuentas? corrientes?|cuentas? de ahorros?)\b/.test(nombreNormalizado(cuenta));
}

function esDisponible(cuenta: PlanCuenta): boolean {
  return esBanco(cuenta) || (cuenta.tipo === 'ACTIVO' && cuenta.naturaleza === 'DEUDORA' &&
    /^(?:caja|efectivo)\b/.test(nombreNormalizado(cuenta)));
}

function esCliente(cuenta: PlanCuenta): boolean {
  return cuenta.tipo === 'ACTIVO' && cuenta.naturaleza === 'DEUDORA' &&
    (cuenta.tipoCuentaReporte === 'CXC' || /^cuentas? por cobrar(?: clientes)?$/.test(nombreNormalizado(cuenta)));
}

function esComisionBancaria(cuenta: PlanCuenta): boolean {
  return cuenta.tipo === 'GASTO' && cuenta.naturaleza === 'DEUDORA' &&
    /\bcomision(?:es)? bancarias?\b/.test(nombreNormalizado(cuenta));
}

const criterios: Record<GuiaAsiento, Record<Lado, (cuenta: PlanCuenta) => boolean>> = {
  COMISION: { debe: esComisionBancaria, haber: esBanco },
  COBRO: { debe: esBanco, haber: esCliente },
  DEPRECIACION: {
    debe: (c) => c.tipo === 'GASTO' && /\bdepreciacion(?:es)?\b/.test(nombreNormalizado(c)),
    haber: (c) => c.tipo === 'ACTIVO' && /\bdepreciacion(?:es)? acumulad/.test(nombreNormalizado(c)),
  },
  PROVISION: { debe: c => c.tipo === 'GASTO', haber: c => c.tipo === 'PASIVO' },
  RESERVA: {
    debe: (c) => c.tipo === 'PATRIMONIO' && /utilidad del ejercicio|ganancia(?:s acumuladas| neta)/.test(nombreNormalizado(c)),
    haber: (c) => c.tipo === 'PATRIMONIO' && /reserva legal/.test(nombreNormalizado(c)),
  },
  COMPRA: {
    debe: (c) => c.naturaleza === 'DEUDORA' &&
      (c.tipo === 'GASTO' || c.esActivoFijo === true || c.tipoCuentaIva === 'IVA_COMPRAS' ||
        (c.tipo === 'ACTIVO' && /\binventarios?\b/.test(nombreNormalizado(c)))),
    haber: (c) => esDisponible(c) || (c.tipo === 'PASIVO' && c.naturaleza === 'ACREEDORA' &&
      (c.tipoCuentaReporte === 'CXP' || /^proveedores\b/.test(nombreNormalizado(c)))),
  },
  VENTA: {
    debe: (c) => esDisponible(c) || esCliente(c),
    haber: (c) => c.naturaleza === 'ACREEDORA' && (c.tipo === 'INGRESO' || c.tipoCuentaIva === 'IVA_VENTAS'),
  },
};

export function guiaParaOperacion(operacion: '' | TipoOperacion, especial: GuiaEspecial = ''): GuiaAsiento | null {
  if (especial) return especial;
  return operacion === 'COMPRA' || operacion === 'VENTA' ? operacion : null;
}

export function indicacionesAsiento(guia: GuiaAsiento | null) {
  return guia ? indicaciones[guia] : null;
}

export function ladoConImporte(debeCentavos: number, haberCentavos: number): Lado | null {
  if (debeCentavos > 0 && haberCentavos === 0) return 'debe';
  if (haberCentavos > 0 && debeCentavos === 0) return 'haber';
  return null;
}

export function orientarCuentas(cuentas: PlanCuenta[], guia: GuiaAsiento | null) {
  const todas: OpcionesCuenta = { sugeridas: [], otras: cuentas };
  if (!guia) return { debe: todas, haber: todas, todas };

  const agrupar = (lado: Lado): OpcionesCuenta => {
    const opciones: OpcionesCuenta = { sugeridas: [], otras: [] };
    for (const cuenta of cuentas) {
      const grupo = criterios[guia][lado](cuenta) ? opciones.sugeridas : opciones.otras;
      grupo.push(cuenta);
    }
    return opciones;
  };
  return { debe: agrupar('debe'), haber: agrupar('haber'), todas };
}

export function pistaCuenta(cuenta: PlanCuenta, lado: Lado | null): string {
  if (esBanco(cuenta)) {
    if (lado) return lado === 'debe' ? 'Debe en Bancos registra una entrada de dinero.' : 'Haber en Bancos registra una salida de dinero.';
    return 'En Bancos, las entradas van al Debe y las salidas al Haber.';
  }

  const aumenta = cuenta.naturaleza === 'DEUDORA' ? 'debe' : 'haber';
  const disminuye = aumenta === 'debe' ? 'haber' : 'debe';
  const etiqueta = { debe: 'Debe', haber: 'Haber' };
  if (lado) return `${etiqueta[lado]} ${lado === aumenta ? 'aumenta' : 'disminuye'} el saldo de esta cuenta.`;
  return `Esta cuenta aumenta en el ${etiqueta[aumenta]} y disminuye en el ${etiqueta[disminuye]}.`;
}
