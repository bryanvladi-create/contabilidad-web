export const TARIFAS_XML_SRI = [
  { codigo: '0', tarifa: 0, nombre: '0 %' },
  { codigo: '2', tarifa: 12, nombre: '12 %' },
  { codigo: '3', tarifa: 14, nombre: '14 %' },
  { codigo: '4', tarifa: 15, nombre: '15 %' },
  { codigo: '5', tarifa: 5, nombre: '5 %' },
  { codigo: '6', tarifa: 0, nombre: 'No objeto de IVA' },
  { codigo: '7', tarifa: 0, nombre: 'Exento de IVA' },
  { codigo: '8', tarifa: 8, nombre: 'IVA diferenciado 8 %' },
  { codigo: '10', tarifa: 13, nombre: '13 %' },
] as const;

export const FORMAS_XML_SRI = [
  { codigo: '01', nombre: 'Sin utilización del sistema financiero' },
  { codigo: '15', nombre: 'Compensación de deudas' },
  { codigo: '16', nombre: 'Tarjeta de débito' },
  { codigo: '17', nombre: 'Dinero electrónico' },
  { codigo: '18', nombre: 'Tarjeta prepago' },
  { codigo: '19', nombre: 'Tarjeta de crédito' },
  { codigo: '20', nombre: 'Otros con utilización del sistema financiero' },
  { codigo: '21', nombre: 'Endoso de títulos' },
] as const;
