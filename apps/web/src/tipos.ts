import type {
  Accion,
  EstadoEquipo,
  MovimientoEquipo,
  OrigenSerial,
  TipoEntrega,
  TipoEquipo,
  TipoMovimiento,
  Ubicacion,
  UnidadCapacidad,
  UnidadMedida,
} from '@egt/domain';

/** Formas de las respuestas de la API que usa la app. */

export interface Aviso {
  codigo: string;
  mensaje: string;
}

export interface Paginacion {
  pagina: number;
  porPagina: number;
  total: number;
  totalPaginas: number;
}

export interface ResumenInventario {
  total: number;
  enStock: number;
  instalados: number;
  enMantenimiento: number;
  dadosDeBaja: number;
  enBodega: number;
  enCampo: number;
}

export interface StockPorTipo {
  datos: {
    tipo: TipoEquipo;
    tipoNombre: string;
    /** En stock (disponibles en bodega o en campo para instalar). */
    cantidad: number;
    instalados: number;
    enMantenimiento: number;
    dadosDeBaja: number;
    total: number;
    aviso?: Aviso;
  }[];
}

export type EstadoGarantia = 'VIGENTE' | 'POR_VENCER' | 'VENCIDA' | 'SIN_DATO';

export interface EquipoEnLista {
  id: string;
  tipo: TipoEquipo;
  tipoNombre: string;
  marca: string | null;
  modelo: string | null;
  serial: string;
  serialFabricante: string | null;
  descripcion: string | null;
  zona: string | null;
  garantiaHasta: string | null;
  garantia: EstadoGarantia;
  pendientes: string[];
  estado: EstadoEquipo;
  estadoNombre: string;
  ubicacion: Ubicacion;
  bodega: { id: string; nombre: string } | null;
  /** null en equipos del histórico que todavía no tienen proyecto. */
  proyecto: { id: string; nombre: string } | null;
  /** Cómo se entregó en su instalación actual. */
  tipoEntrega: TipoEntrega | null;
  usuarioFinal: { id: string; nombre: string; cedula: string } | null;
  valorPagado: number | null;
  fechaFabricacion: string | null;
  vidaUtilPropia: number | null;
  valorActual: number | null;
  estadoVida: EstadoVidaUtil | null;
}

export interface ListaEquipos {
  datos: EquipoEnLista[];
  paginacion: Paginacion;
  aviso?: Aviso;
}

export interface Instalacion {
  id: string;
  tipoEntrega: TipoEntrega;
  /** Equipo al que reemplazó (reposición registrada en el sistema). */
  reemplazaA: { id: string; serial: string } | null;
  usuarioFinal: { id: string; nombre: string; cedula: string; telefono: string | null; niu: string | null };
  ubicacion: { vereda: string | null; municipio: string | null; departamento: string | null };
  fechaInstalacion: string;
  tecnico: string | null;
  vigente: boolean;
  finalizadaEn: string | null;
  motivoFin: string | null;
}

export interface HojaDeVida {
  equipo: {
    id: string;
    tipo: TipoEquipo;
    tipoNombre: string;
    marca: string | null;
    modelo: string | null;
    serial: string;
    origenSerial: OrigenSerial;
    serialFabricante: string | null;
    descripcion: string | null;
    zona: string | null;
    garantiaHasta: string | null;
    garantia: EstadoGarantia;
    pendientes: string[];
    potencia: number | null;
    unidad: UnidadCapacidad | null;
    estado: EstadoEquipo;
    estadoNombre: string;
    fechaIngreso: string;
    fechaFabricacion: string | null;
    vidaUtil: VidaUtilEquipo | null;
    ubicacion: Ubicacion;
    bodega: { id: string; nombre: string; municipio: string } | null;
    accionesPermitidas: Accion[];
    movimientosPosibles: MovimientoEquipo[];
  };
  proyecto: { id: string; nombre: string; vereda: string; municipio: string; departamento: string } | null;
  compra: { proveedor: string; nit: string | null; numeroFactura: string | null; fechaCompra: string | null; valorPagado: number | null } | null;
  valorPagado: number | null;
  instalacionActual: Instalacion | null;
  instalacionesAnteriores: Instalacion[];
  /** Equipos que reemplazaron a este por falla. */
  reemplazadoPor: { id: string; serial: string; fecha: string }[];
  /** Otros equipos entregados al mismo usuario. */
  otrosDelUsuario: {
    id: string;
    serial: string;
    tipo: TipoEquipo;
    tipoNombre: string;
    estado: EstadoEquipo;
    estadoNombre: string;
    vigente: boolean;
    tipoEntrega: TipoEntrega;
    fechaInstalacion: string;
  }[];
  historial: {
    id: string;
    tipo: string;
    descripcion: string;
    estadoAnterior: EstadoEquipo | null;
    estadoNuevo: EstadoEquipo;
    ocurridoEn: string;
    registradoEn: string;
    autor: string | null;
  }[];
}

export interface ResumenProyecto {
  total: number;
  instalados: number;
  enStock: number;
  enMantenimiento: number;
  dadosDeBaja: number;
}

export interface ProyectoEnLista {
  id: string;
  nombre: string;
  vereda: string;
  municipio: string;
  departamento: string;
  fechaInicio: string;
  resumen: ResumenProyecto;
}

export interface FichaProyecto {
  proyecto: Omit<ProyectoEnLista, 'resumen'> & { descripcion: string | null };
  resumen: ResumenProyecto & { enBodega: number; enCampo: number };
  usuariosAtendidos: number;
  /** Equipos entregados como reposición dentro del proyecto. */
  reposiciones: number;
  porTipo: StockPorTipo['datos'];
  porZona: { zona: string; equipos: number }[];
  /** Los primeros 20; el resto se ve en Equipos con el filtro del proyecto. */
  equipos: { id: string; tipo: TipoEquipo; tipoNombre: string; marca: string | null; modelo: string | null; serial: string; estado: EstadoEquipo; estadoNombre: string }[];
}

export interface BodegaEnLista {
  id: string;
  nombre: string;
  municipio: string;
  departamento: string;
  direccion: string | null;
  equipos: number;
  articulos: number;
  valorActual: number;
}

export interface ArticuloConCantidad {
  id: string;
  codigo: string;
  nombre: string;
  unidad: UnidadMedida;
  cantidad: number;
}

export interface UnidadEnBodega {
  id: string;
  serial: string;
  serialFabricante: string | null;
  estado: EstadoEquipo;
  estadoNombre: string;
  descripcion: string | null;
  zona: string | null;
  pendientes: string[];
  garantiaHasta: string | null;
  valorPagado: number | null;
  fechaIngreso: string;
  fechaFabricacion: string | null;
  proyecto: string | null;
  valorActual: number | null;
  finVidaUtil: string | null;
  estadoVida: EstadoVidaUtil | null;
}

/** Equipos de una bodega con la misma especificación (tipo, marca, modelo y potencia). */
export interface EspecificacionBodega {
  clave: string;
  tipo: TipoEquipo;
  tipoNombre: string;
  marca: string | null;
  modelo: string | null;
  potencia: number | null;
  unidad: string | null;
  cantidad: number;
  porEstado: Partial<Record<EstadoEquipo, number>>;
  valorTotal: number;
  valorActual: number;
  conValor: number;
  equipos: UnidadEnBodega[];
}

export interface DetalleBodega {
  bodega: { id: string; nombre: string; municipio: string; departamento: string; direccion: string | null };
  equipos: { tipo: TipoEquipo; tipoNombre: string; estado: EstadoEquipo; estadoNombre: string; cantidad: number }[];
  especificaciones: EspecificacionBodega[];
  totalEquipos: number;
  recortado: boolean;
  articulos: ArticuloConCantidad[];
  aviso?: Aviso;
}

export interface ArticuloEnLista {
  id: string;
  codigo: string;
  nombre: string;
  unidad: UnidadMedida;
  descripcion: string | null;
  enBodegas: number;
  enCampo: number;
}

export interface Kardex {
  articulo: { id: string; codigo: string; nombre: string; unidad: UnidadMedida; descripcion: string | null };
  existencias: { cantidad: number; lugar: { tipo: 'BODEGA' | 'PROYECTO'; id: string; nombre: string } }[];
  movimientos: {
    movimientoId: string;
    numero: string;
    tipo: TipoMovimiento;
    tipoNombre: string;
    cantidad: number;
    origen: string | null;
    destino: string | null;
    proyecto: string | null;
    responsable: string | null;
    ocurridoEn: string;
  }[];
  aviso?: Aviso;
}

export interface MovimientoEnLista {
  id: string;
  numero: string;
  tipo: TipoMovimiento;
  tipoNombre: string;
  origen: string | null;
  destino: string | null;
  proyecto: string | null;
  responsable: string | null;
  ocurridoEn: string;
  equipos: number;
  articulos: number;
}

export interface ListaMovimientos {
  datos: MovimientoEnLista[];
  paginacion: Paginacion;
  aviso?: Aviso;
}

export interface DetalleMovimiento {
  id: string;
  numero: string;
  tipo: TipoMovimiento;
  tipoNombre: string;
  origen: string | null;
  destino: string | null;
  proyecto: string | null;
  responsable: string | null;
  observacion: string | null;
  ocurridoEn: string;
  autor: string | null;
  compra: { proveedor: string; nit: string; numeroFactura: string; fechaCompra: string } | null;
  equipos: { id: string; serial: string; tipo: TipoEquipo; tipoNombre: string; marca: string; modelo: string }[];
  articulos: (ArticuloConCantidad & { valorUnitario: number | null })[];
}

export interface UsuarioEnLista {
  id: string;
  nombre: string;
  correo: string;
  rol: 'ADMIN' | 'USUARIO';
  activo: boolean;
  creadoEn: string;
  ultimoIngreso: string | null;
  /** Se registró y nunca ha entrado porque espera autorización. */
  pendiente: boolean;
  /** La cuenta principal (logística): no se le puede quitar el rol ni desactivar. */
  principal: boolean;
}

export interface Conflicto {
  id: string;
  tipo: string;
  payload: Record<string, unknown>;
  ocurridoEn: string;
  recibidoEn: string;
  dispositivoId: string | null;
  autor: string | null;
  error: Aviso & { detalles?: { campo: string; problema: string }[] };
}

// ── Usuarios finales ─────────────────────────────────────────────────────

export interface ZonaDeUsuarios {
  /** Nombre normalizado (minúsculas, sin tildes): sirve para filtrar. */
  llave: string;
  zona: string;
  departamento: string | null;
  usuarios: number;
  conEquipo: number;
  instalados: number;
  reposiciones: number;
  /** Municipio (código DANE) elegido por el administrador para el mapa. */
  municipioCodigo: string | null;
}

export interface ResumenUsuarios {
  usuarios: number;
  conEquipo: number;
  entregas: number;
  instalados: number;
  reposiciones: number;
  zonas: ZonaDeUsuarios[];
}

export interface UsuarioFinalEnLista {
  id: string;
  nombre: string;
  cedula: string;
  telefono: string | null;
  niu: string | null;
  zonas: string[];
  equiposActuales: number;
  entregas: number;
  reposiciones: number;
  /** null si ninguna entrega tiene fecha (histórico sin fecha de entrega). */
  ultimaEntrega: string | null;
}

export interface FichaUsuarioFinal {
  usuario: { id: string; nombre: string; cedula: string; telefono: string | null; niu: string | null };
  entregas: {
    instalacionId: string;
    equipoId: string;
    serial: string;
    tipo: TipoEquipo;
    tipoNombre: string;
    marca: string | null;
    modelo: string | null;
    estado: EstadoEquipo;
    estadoNombre: string;
    vigente: boolean;
    tipoEntrega: TipoEntrega;
    fecha: string;
    finalizadaEn: string | null;
    motivoFin: string | null;
    zona: string;
    vereda: string | null;
    proyecto: string | null;
    reemplazaSerial: string | null;
    reemplazaId: string | null;
    /** El archivo no traía la fecha de entrega: la fecha es la de la importación. */
    sinFecha: boolean;
  }[];
}

// ── Valor y vida útil ──────────────────────────────────────────────────────

export type EstadoVidaUtil = 'VIGENTE' | 'PROXIMA' | 'CUMPLIDA';

export interface SumaValor {
  equipos: number;
  conValor: number;
  valorCompra: number;
  valorActual: number;
}

export interface ValorInventario {
  total: SumaValor;
  vidaUtil: { proximas: number; cumplidas: number };
  porEstado: (SumaValor & { estado: EstadoEquipo; estadoNombre: string })[];
  porTipo: { tipo: TipoEquipo; tipoNombre: string; porEstado: Record<EstadoEquipo, SumaValor>; activos: SumaValor }[];
  porBodega: (SumaValor & { id: string; nombre: string; municipio: string })[];
  porZona: (SumaValor & { zona: string })[];
}

export interface VidaUtilEquipo {
  anios: number | null;
  delTipo: boolean;
  inicio: string;
  inicioDesde: 'FABRICACION' | 'COMPRA' | 'INGRESO';
  fin: string | null;
  estado: EstadoVidaUtil | null;
  diasRestantes: number | null;
  valorActual: number | null;
}

export interface VidaUtilTipo {
  tipo: TipoEquipo;
  tipoNombre: string;
  anios: number | null;
  equipos: number;
  conVidaPropia: number;
}
