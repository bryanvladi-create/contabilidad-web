import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../core/api.config';

export interface DatosProducto {
  codigo: string;
  nombre: string;
  unidad: string;
  activo: boolean;
}
export interface Producto extends DatosProducto { id: string }

export type TipoFactura = 'COMPRA' | 'VENTA';
type TipoMovimiento = TipoFactura | 'DEVOLUCION_COMPRA' | 'DEVOLUCION_VENTA';

export interface FacturaInventario {
  id: string;
  tipo: TipoFactura;
  numeroAsiento: string;
  tercero: string;
  fecha: string;
  ambiente: number;
  lineas: { descripcion: string; cantidad: string }[];
  productos: { indice: number; productoId: string }[];
}
export interface Kardex {
  producto: Producto;
  existencias: string;
  valorExistencias: string | null;
  costoPromedio: string | null;
  costoVentaNeto: string | null;
  pendienteDesde: string | null;
  movimientos: {
    asientoId: string; numeroAsiento: string; fecha: string; tipo: TipoMovimiento;
    documento: string; referencia: string | null; indice: number;
    entrada: string; salida: string; saldo: string;
    costoUnitario: string | null; valorMovimiento: string | null;
    valorSaldo: string | null; costoVenta: string | null;
  }[];
}

@Injectable({ providedIn: 'root' })
export class InventarioService {
  private readonly http = inject(HttpClient);
  private readonly url = API_URL + '/inventario';

  productos() { return this.http.get<Producto[]>(this.url + '/productos'); }

  guardar(datos: DatosProducto, id?: string) {
    return id ? this.http.patch<Producto>(this.url + '/productos/' + id, datos) :
      this.http.post<Producto>(this.url + '/productos', datos);
  }

  kardex(id: string) { return this.http.get<Kardex>(this.url + '/kardex/' + id); }

  facturas(numero: string) {
    return this.http.get<FacturaInventario[]>(this.url + '/facturas', { params: { numero } });
  }

  vincular(factura: FacturaInventario, indice: number, productoId: string) {
    return this.http.post<{ productoId: string }>(this.url + '/vinculos',
      { tipo: factura.tipo, facturaId: factura.id, indice, productoId });
  }
}
