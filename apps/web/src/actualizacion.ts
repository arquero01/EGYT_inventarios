import { VIDA_UTIL_MAXIMA, VIDA_UTIL_MINIMA, esFechaFutura, esFechaValida, normalizarSerial } from '@egt/domain';
import { fecha, normalizar, numero, texto, type Celda } from './importacion.ts';

/**
 * Actualizar datos de equipos que ya están en el sistema desde un Excel:
 * fecha de fabricación, vida útil, valor pagado y fin de garantía. Cada fila
 * se identifica por el serial o código interno; una celda vacía no cambia
 * nada. Lo usa el administrador para completar en bloque los datos del
 * inventario histórico.
 */

/** 0,5 con coma decimal, como se escribe en Colombia. */
const MINIMA = String(VIDA_UTIL_MINIMA).replace('.', ',');

export type CampoActualizable = 'fechaFabricacion' | 'vidaUtilAnios' | 'valorPagado' | 'garantiaHasta';

export const COLUMNAS_ACTUALIZAR: { clave: 'serial' | CampoActualizable; titulo: string; ayuda: string; alias: string[] }[] = [
  { clave: 'serial', titulo: 'Serial o código interno', ayuda: 'Obligatorio. Como aparece en el sistema', alias: ['serial', 'codigo interno', 'codigo', 'serial o codigo', 'numero de serie'] },
  { clave: 'fechaFabricacion', titulo: 'Fecha de fabricación', ayuda: 'Por ejemplo 15/03/2024', alias: ['fecha fabricacion', 'fabricacion', 'fecha de fabricacion'] },
  { clave: 'vidaUtilAnios', titulo: 'Vida útil (años)', ayuda: `De ${MINIMA} a ${VIDA_UTIL_MAXIMA}. Vacío: la de su tipo`, alias: ['vida util', 'vida util anos', 'vida util en anos'] },
  { clave: 'valorPagado', titulo: 'Valor pagado', ayuda: 'En pesos, por ejemplo 1.250.000', alias: ['valor', 'valor pagado', 'precio', 'costo', 'valor unitario'] },
  { clave: 'garantiaHasta', titulo: 'Fin de garantía', ayuda: 'Por ejemplo 31/12/2027', alias: ['fin de garantia', 'garantia hasta', 'fecha fin de garantia', 'vence garantia'] },
];

/** Columnas de solo lectura que trae la hoja descargada (para reconocer el equipo); se ignoran al subir. */
export const COLUMNAS_INFORMATIVAS = ['Tipo', 'Marca', 'Modelo', 'Descripción', 'Estado', 'Bodega o zona'];

const ALIAS = new Map<string, 'serial' | CampoActualizable>();
for (const c of COLUMNAS_ACTUALIZAR) for (const n of [c.titulo, ...c.alias]) ALIAS.set(normalizar(n), c.clave);

export interface FilaActualizacion {
  fila: number;
  serial: string;
  /** Solo los campos con valor en el archivo. */
  cambios: Partial<Record<CampoActualizable, string | number>>;
  errores: string[];
}

export interface LecturaActualizacion {
  filas: FilaActualizacion[];
  problemas: string[];
}

export const MAXIMO_FILAS_ACTUALIZAR = 3000;

export function leerActualizacion(datos: Celda[][], hoy: Date = new Date()): LecturaActualizacion {
  // Encabezados en alguna de las primeras 10 filas.
  let indice = -1;
  let columnas = new Map<'serial' | CampoActualizable, number>();
  for (let i = 0; i < Math.min(10, datos.length); i++) {
    const encontradas = new Map<'serial' | CampoActualizable, number>();
    (datos[i] ?? []).forEach((celda, j) => {
      const clave = ALIAS.get(normalizar(texto(celda)));
      if (clave && !encontradas.has(clave)) encontradas.set(clave, j);
    });
    if (encontradas.has('serial') && encontradas.size > columnas.size) {
      indice = i;
      columnas = encontradas;
    }
  }
  if (indice < 0) return { filas: [], problemas: ['No se encontró la columna «Serial o código interno». Use la hoja que se descarga en esta pantalla.'] };
  if (columnas.size < 2) {
    return { filas: [], problemas: ['El archivo no tiene ninguna columna para actualizar (fecha de fabricación, vida útil, valor pagado o fin de garantía).'] };
  }

  const filas: FilaActualizacion[] = [];
  const problemas: string[] = [];
  const vistos = new Map<string, number>();
  for (let i = indice + 1; i < datos.length; i++) {
    const celdas = datos[i] ?? [];
    const valor = (c: 'serial' | CampoActualizable): Celda => (columnas.has(c) ? celdas[columnas.get(c)!] : null);
    const serial = texto(valor('serial'));
    const conDatos = [...columnas.keys()].some((c) => c !== 'serial' && texto(valor(c)) !== '');
    if (!serial && !conDatos) continue;
    if (filas.length >= MAXIMO_FILAS_ACTUALIZAR) {
      problemas.push(`Solo se leyeron las primeras ${MAXIMO_FILAS_ACTUALIZAR} filas. Divida el archivo en partes.`);
      break;
    }
    const errores: string[] = [];
    const cambios: FilaActualizacion['cambios'] = {};
    if (!serial) errores.push('Falta el serial o código interno');
    else {
      const llave = normalizarSerial(serial);
      if (vistos.has(llave)) errores.push(`Serial repetido: ya está en la fila ${vistos.get(llave)}`);
      else vistos.set(llave, i + 1);
    }
    for (const c of ['fechaFabricacion', 'garantiaHasta'] as const) {
      const celda = valor(c);
      if (texto(celda) === '') continue;
      const f = fecha(celda);
      const titulo = COLUMNAS_ACTUALIZAR.find((x) => x.clave === c)!.titulo;
      if (!f || !esFechaValida(f)) errores.push(`${titulo}: «${texto(celda)}» no es una fecha (use 15/03/2024)`);
      else if (c === 'fechaFabricacion' && esFechaFutura(f, hoy)) errores.push(`${titulo}: no puede ser una fecha futura`);
      else cambios[c] = f;
    }
    if (texto(valor('vidaUtilAnios')) !== '') {
      const n = numero(valor('vidaUtilAnios'));
      if (!Number.isFinite(n) || n < VIDA_UTIL_MINIMA || n > VIDA_UTIL_MAXIMA) errores.push(`Vida útil: «${texto(valor('vidaUtilAnios'))}» debe ser de ${MINIMA} a ${VIDA_UTIL_MAXIMA} años`);
      else cambios.vidaUtilAnios = n;
    }
    if (texto(valor('valorPagado')) !== '') {
      const n = numero(valor('valorPagado'));
      if (!Number.isFinite(n) || n <= 0) errores.push(`Valor pagado: «${texto(valor('valorPagado'))}» no es un valor en pesos`);
      else cambios.valorPagado = Math.round(n * 100) / 100;
    }
    if (errores.length === 0 && Object.keys(cambios).length === 0) continue; // fila sin nada que cambiar
    filas.push({ fila: i + 1, serial, cambios, errores });
  }
  if (filas.length === 0 && problemas.length === 0) problemas.push('No hay datos para actualizar debajo de los encabezados.');
  return { filas, problemas };
}

/** Los campos del equipo actual que el archivo cambia de verdad (los iguales se omiten). */
export function cambiosReales(
  fila: FilaActualizacion,
  actual: { fechaFabricacion: string | null; vidaUtilAnios: number | null; valorPagado: number | null; garantiaHasta: string | null },
): Partial<Record<CampoActualizable, string | number>> {
  const salida: Partial<Record<CampoActualizable, string | number>> = {};
  for (const [campo, valor] of Object.entries(fila.cambios) as [CampoActualizable, string | number][]) {
    if (actual[campo] !== valor) salida[campo] = valor;
  }
  return salida;
}

export const NOMBRE_CAMPO_ACTUALIZABLE: Record<CampoActualizable, string> = {
  fechaFabricacion: 'fabricación',
  vidaUtilAnios: 'vida útil',
  valorPagado: 'valor',
  garantiaHasta: 'garantía',
};
