import { describe, expect, it } from 'vitest';
import { cambiosReales, leerActualizacion } from '../src/actualizacion.ts';

const hoy = new Date('2026-12-04T12:00:00Z');

describe('Actualizar equipos desde Excel', () => {
  it('lee la hoja descargada: ignora las columnas grises y las celdas vacías', () => {
    const r = leerActualizacion(
      [
        ['Serial o código interno', 'Tipo', 'Marca', 'Fecha de fabricación', 'Vida útil (años)', 'Valor pagado', 'Fin de garantía'],
        ['EG&T-BGEL-0051', 'Batería de gel', 'Ritar', new Date('2023-05-10T00:00:00Z'), '', '1.303.407', ''],
        ['EG&T-BGEL-0052', 'Batería de gel', 'Ritar', '', 7.5, '', '31/12/2027'],
        ['EG&T-BGEL-0053', 'Batería de gel', 'Ritar', '', '', '', ''],
      ],
      hoy,
    );
    expect(r.problemas).toEqual([]);
    expect(r.filas).toEqual([
      { fila: 2, serial: 'EG&T-BGEL-0051', cambios: { fechaFabricacion: '2023-05-10', valorPagado: 1303407 }, errores: [] },
      { fila: 3, serial: 'EG&T-BGEL-0052', cambios: { vidaUtilAnios: 7.5, garantiaHasta: '2027-12-31' }, errores: [] },
    ]);
  });

  it('marca fechas futuras, vida útil fuera de rango, valores raros y seriales repetidos', () => {
    const r = leerActualizacion(
      [
        ['Serial', 'Fecha de fabricación', 'Vida útil', 'Valor'],
        ['A-1', '15/01/2030', 80, 'mucho'],
        ['A-1', '', 5, ''],
        ['', '01/01/2020', '', ''],
      ],
      hoy,
    );
    expect(r.filas[0]!.errores).toEqual([
      'Fecha de fabricación: no puede ser una fecha futura',
      'Vida útil: «80» debe ser de 0,5 a 60 años',
      'Valor pagado: «mucho» no es un valor en pesos',
    ]);
    expect(r.filas[1]!.errores).toEqual(['Serial repetido: ya está en la fila 2']);
    expect(r.filas[2]!.errores).toEqual(['Falta el serial o código interno']);
  });

  it('pide la columna del serial y al menos una para actualizar', () => {
    expect(leerActualizacion([['Marca', 'Valor'], ['x', 1]]).problemas[0]).toContain('Serial o código interno');
    expect(leerActualizacion([['Serial', 'Marca'], ['x', 'y']]).problemas[0]).toContain('ninguna columna para actualizar');
  });

  it('solo envía lo que cambia de verdad', () => {
    const fila = { fila: 2, serial: 'A', cambios: { fechaFabricacion: '2023-05-10', valorPagado: 1000 }, errores: [] };
    expect(cambiosReales(fila, { fechaFabricacion: '2023-05-10', vidaUtilAnios: null, valorPagado: 900, garantiaHasta: null })).toEqual({ valorPagado: 1000 });
    expect(cambiosReales(fila, { fechaFabricacion: '2023-05-10', vidaUtilAnios: null, valorPagado: 1000, garantiaHasta: null })).toEqual({});
  });
});
