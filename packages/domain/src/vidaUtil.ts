import type { TipoEquipo } from './catalogos.ts';
import { fechaColombia } from './utilidades.ts';

/**
 * Vida útil y valor actual de los equipos.
 *
 * La vida útil cuenta desde la fecha de fabricación; si no se conoce, desde la
 * fecha de compra y, si tampoco, desde que el equipo entró al sistema. El
 * valor actual es una estimación por depreciación en línea recta: el valor
 * pagado baja por partes iguales cada día hasta llegar a cero al cumplir la
 * vida útil.
 */

/** Años sugeridos por tipo (el administrador los puede cambiar en Configuración). */
export const VIDA_UTIL_SUGERIDA: Record<TipoEquipo, number> = {
  PANEL_SOLAR: 25,
  BATERIA_GEL: 5,
  BATERIA_LITIO: 10,
  INVERSOR: 10,
  MEDIDOR: 15,
  CONTROLADOR: 10,
};

export const VIDA_UTIL_MINIMA = 0.5;
export const VIDA_UTIL_MAXIMA = 60;
/** Faltando menos de esto para cumplir la vida útil, el equipo se marca "próximo a cumplirla". */
export const DIAS_AVISO_VIDA_UTIL = 365;

export type EstadoVidaUtil = 'VIGENTE' | 'PROXIMA' | 'CUMPLIDA';
export type InicioVidaUtil = 'FABRICACION' | 'COMPRA' | 'INGRESO';

export const NOMBRE_INICIO_VIDA_UTIL: Record<InicioVidaUtil, string> = {
  FABRICACION: 'fecha de fabricación',
  COMPRA: 'fecha de compra',
  INGRESO: 'fecha de ingreso al sistema',
};

export const NOMBRE_ESTADO_VIDA_UTIL: Record<EstadoVidaUtil, string> = {
  VIGENTE: 'Vigente',
  PROXIMA: 'Próxima a cumplirse',
  CUMPLIDA: 'Cumplida',
};

export interface DatosVidaUtil {
  fechaFabricacion: string | null;
  fechaCompra: string | null;
  fechaIngreso: string;
  /** Años: los del equipo o, si no tiene, los de su tipo. */
  vidaUtilAnios: number | null;
  valorPagado: number | null;
}

export interface VidaUtil {
  inicio: string;
  inicioDesde: InicioVidaUtil;
  fin: string | null;
  /** 0 a 1: qué parte de la vida útil ya pasó. */
  consumida: number | null;
  diasRestantes: number | null;
  estado: EstadoVidaUtil | null;
  valorActual: number | null;
}

const DIA_MS = 86_400_000;
const aDia = (f: string) => Date.UTC(Number(f.slice(0, 4)), Number(f.slice(5, 7)) - 1, Number(f.slice(8, 10)));
const aFecha = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Suma años a una fecha, redondeados a meses (2,5 años = 30 meses). Si el día
 * no existe en el mes final (31 de abril, 29 de febrero), queda en el último
 * día del mes: igual que PostgreSQL, para que la pantalla y los totales coincidan.
 */
export function sumarAnios(fecha: string, anios: number): string {
  const meses = Math.round(anios * 12);
  const total = Number(fecha.slice(0, 4)) * 12 + Number(fecha.slice(5, 7)) - 1 + meses;
  const a = Math.floor(total / 12);
  const m = total % 12;
  const ultimo = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
  return aFecha(Date.UTC(a, m, Math.min(Number(fecha.slice(8, 10)), ultimo)));
}

export function calcularVidaUtil(d: DatosVidaUtil, hoy: string = fechaColombia()): VidaUtil {
  const inicioDesde: InicioVidaUtil = d.fechaFabricacion ? 'FABRICACION' : d.fechaCompra ? 'COMPRA' : 'INGRESO';
  const inicio = d.fechaFabricacion ?? d.fechaCompra ?? d.fechaIngreso;
  if (!d.vidaUtilAnios || d.vidaUtilAnios <= 0) {
    return { inicio, inicioDesde, fin: null, consumida: null, diasRestantes: null, estado: null, valorActual: null };
  }
  const fin = sumarAnios(inicio, d.vidaUtilAnios);
  const total = Math.max(1, (aDia(fin) - aDia(inicio)) / DIA_MS);
  const pasados = Math.max(0, (aDia(hoy) - aDia(inicio)) / DIA_MS);
  const consumida = Math.min(1, pasados / total);
  const diasRestantes = Math.round((aDia(fin) - aDia(hoy)) / DIA_MS);
  const estado: EstadoVidaUtil = diasRestantes <= 0 ? 'CUMPLIDA' : diasRestantes <= DIAS_AVISO_VIDA_UTIL ? 'PROXIMA' : 'VIGENTE';
  const valorActual = d.valorPagado === null ? null : Math.round(d.valorPagado * (1 - consumida));
  return { inicio, inicioDesde, fin, consumida, diasRestantes, estado, valorActual };
}
