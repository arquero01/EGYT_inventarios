import { useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router';
import { FalloApi, enviarComando, pedir } from '../api.ts';
import {
  COLUMNAS_ACTUALIZAR,
  COLUMNAS_INFORMATIVAS,
  NOMBRE_CAMPO_ACTUALIZABLE,
  cambiosReales,
  leerActualizacion,
  type LecturaActualizacion,
} from '../actualizacion.ts';
import { normalizarSerial } from '@egt/domain';
import { cantidad, fecha, pesos } from '../formato.ts';
import { idFijo } from '../historico.ts';
import { leerCsv, type Celda } from '../importacion.ts';
import type { EquipoEnLista, ListaEquipos } from '../tipos.ts';
import { Aviso, Boton, Insignia, Pagina, Seccion } from '../ui/componentes.tsx';
import { Icono } from '../ui/iconos.tsx';

/**
 * Completar en bloque datos de equipos que ya están en el sistema (fecha de
 * fabricación, vida útil, valor y garantía) desde un Excel. Se descarga una
 * hoja con los equipos y sus datos actuales, se llena lo que falta y se sube.
 * Cada cambio queda en el historial del equipo como una corrección.
 */

type Estado = { estado: 'enviando' } | { estado: 'ok' } | { estado: 'error'; mensaje: string };

/** Todos los equipos del sistema con sus datos actuales (para la hoja y para comparar). */
async function cargarEquipos(avance: (n: number) => void): Promise<EquipoEnLista[]> {
  const equipos: EquipoEnLista[] = [];
  for (let pagina = 1; ; pagina++) {
    const r = await pedir<ListaEquipos>('GET', `/equipos?porPagina=100&pagina=${pagina}`);
    equipos.push(...r.datos);
    avance(equipos.length);
    if (pagina >= r.paginacion.totalPaginas) break;
  }
  return equipos;
}

const actualDe = (e: EquipoEnLista) => ({
  fechaFabricacion: e.fechaFabricacion,
  vidaUtilAnios: e.vidaUtilPropia,
  valorPagado: e.valorPagado,
  garantiaHasta: e.garantiaHasta,
});

const ENCABEZADO = { fontWeight: 'bold' as const, backgroundColor: '#0A2540', color: '#FFFFFF' };
const EDITABLE = { fontWeight: 'bold' as const, backgroundColor: '#005BA6', color: '#FFFFFF' };
const EN_PARALELO = 6;

const mostrar = (campo: string, v: string | number) =>
  campo === 'valorPagado' ? pesos(Number(v)) : campo === 'vidaUtilAnios' ? `${cantidad(Number(v))} años` : fecha(String(v));

export function ActualizarEquipos() {
  const entrada = useRef<HTMLInputElement>(null);
  const detener = useRef(false);
  const [descargando, setDescargando] = useState<number | null>(null);
  const [archivo, setArchivo] = useState<string | null>(null);
  const [errorArchivo, setErrorArchivo] = useState<string | null>(null);
  const [lectura, setLectura] = useState<LecturaActualizacion | null>(null);
  const [estados, setEstados] = useState<Record<number, Estado>>({});
  const [trabajando, setTrabajando] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);
  const [actuales, setActuales] = useState<Map<string, EquipoEnLista> | null>(null);
  const [cargando, setCargando] = useState<number | null>(null);

  // Cada fila contra el equipo actual: lo que cambia de verdad, si no existe o si ya tiene esos datos.
  const revisadas = (lectura?.filas ?? []).map((f) => {
    const equipo = actuales?.get(normalizarSerial(f.serial)) ?? null;
    const cambios = equipo && f.errores.length === 0 ? cambiosReales(f, actualDe(equipo)) : {};
    return { f, equipo, cambios, n: Object.keys(cambios).length };
  });
  const listas = revisadas.filter((r) => r.equipo && r.n > 0);
  const conErrores = revisadas.filter((r) => r.f.errores.length > 0);
  const noExisten = actuales ? revisadas.filter((r) => r.f.errores.length === 0 && !r.equipo) : [];
  const sinCambios = revisadas.filter((r) => r.equipo && r.n === 0 && r.f.errores.length === 0);
  const visibles = revisadas.filter((r) => r.n > 0 || r.f.errores.length > 0 || (actuales && !r.equipo));
  const cuenta = (e: Estado['estado']) => Object.values(estados).filter((x) => x.estado === e).length;
  const terminadas = cuenta('ok') + cuenta('error');

  // ── Hoja con los equipos actuales ────────────────────────────────────────
  const descargarHoja = async () => {
    setDescargando(0);
    try {
      const equipos = await cargarEquipos(setDescargando);
      const { default: escribir } = await import('write-excel-file/browser');
      const fechaExcel = (f: string | null) => (f ? { value: new Date(`${f}T12:00:00Z`), format: 'dd/mm/yyyy' } : null);
      await escribir(
        [
          {
            sheet: 'Equipos',
            data: [
              [
                { value: COLUMNAS_ACTUALIZAR[0]!.titulo, ...ENCABEZADO },
                ...COLUMNAS_INFORMATIVAS.map((t) => ({ value: t, ...ENCABEZADO })),
                ...COLUMNAS_ACTUALIZAR.slice(1).map((c) => ({ value: c.titulo, ...EDITABLE })),
              ],
              ...equipos.map((e) => [
                e.serial,
                e.tipoNombre,
                e.marca,
                e.modelo,
                e.descripcion,
                e.estadoNombre,
                e.bodega?.nombre ?? e.zona,
                fechaExcel(e.fechaFabricacion),
                e.vidaUtilPropia,
                e.valorPagado,
                fechaExcel(e.garantiaHasta),
              ]),
            ],
            columns: [{ width: 22 }, { width: 18 }, { width: 14 }, { width: 18 }, { width: 40 }, { width: 16 }, { width: 22 }, { width: 20 }, { width: 16 }, { width: 16 }, { width: 18 }],
            stickyRowsCount: 1,
          },
          {
            sheet: 'Instrucciones',
            data: [
              ['Columna', 'Qué escribir'].map((t) => ({ value: t, ...ENCABEZADO })),
              ...COLUMNAS_ACTUALIZAR.map((c) => [{ value: c.titulo, fontWeight: 'bold' as const }, c.ayuda]),
              [],
              ['Llene solo las columnas azules. Una celda vacía no cambia nada; las columnas grises son para reconocer el equipo y no se leen.'],
              ['No cambie el serial: con él se encuentra cada equipo. Puede borrar las filas que no va a actualizar.'],
            ],
            columns: [{ width: 26 }, { width: 90 }],
          },
        ],
        {},
      ).toFile('actualizar-equipos-egt.xlsx');
    } catch (e) {
      setErrorArchivo(e instanceof FalloApi ? e.error.mensaje : 'No se pudo descargar la hoja de equipos.');
    } finally {
      setDescargando(null);
    }
  };

  // ── Lectura del archivo ──────────────────────────────────────────────────
  const leerArchivo = async (f: File) => {
    setArchivo(f.name);
    setErrorArchivo(null);
    setLectura(null);
    setEstados({});
    try {
      let datos: Celda[][];
      if (/\.csv$/i.test(f.name)) datos = leerCsv(await f.text());
      else if (/\.xlsx$/i.test(f.name)) {
        const { default: leerXlsx } = await import('read-excel-file/browser');
        const hojas = await leerXlsx(f);
        const lecturas = hojas.map((h) => leerActualizacion(h.data as unknown as Celda[][]));
        datos = [];
        setLectura(lecturas.find((l) => l.filas.length > 0) ?? lecturas[0] ?? { filas: [], problemas: ['El archivo está vacío.'] });
      } else {
        setErrorArchivo('Use un archivo .xlsx (Excel) o .csv.');
        return;
      }
      if (datos.length > 0) setLectura(leerActualizacion(datos));
      // Los datos actuales de todos los equipos, para saber qué cambia de verdad.
      setCargando(0);
      const equipos = await cargarEquipos(setCargando);
      setActuales(new Map(equipos.map((e) => [normalizarSerial(e.serial), e])));
      setCargando(null);
    } catch (e) {
      setCargando(null);
      if (e instanceof FalloApi) {
        setErrorArchivo(e.error.mensaje);
        return;
      }
      setErrorArchivo('No se pudo leer el archivo. Ábralo en Excel, guárdelo como .xlsx e intente de nuevo.');
    }
  };

  const alSoltar = (e: DragEvent) => {
    e.preventDefault();
    setArrastrando(false);
    const f = e.dataTransfer.files[0];
    if (f) void leerArchivo(f);
  };

  // ── Actualizar ───────────────────────────────────────────────────────────
  const actualizarFila = async ({ f: fila, equipo, cambios }: (typeof revisadas)[number]) => {
    setEstados((s) => ({ ...s, [fila.fila]: { estado: 'enviando' } }));
    try {
      const payload = { equipoId: equipo!.id, ...cambios, motivo: `Actualización desde Excel (${archivo ?? 'archivo'})`.slice(0, 300) };
      // Mismo cambio sobre el mismo equipo → mismo id: subir el archivo dos veces no repite nada.
      await enviarComando('EDITAR_EQUIPO', payload, idFijo(`actualizar|${equipo!.id}|${JSON.stringify(cambios)}`));
      setEstados((s) => ({ ...s, [fila.fila]: { estado: 'ok' } }));
    } catch (err) {
      const mensaje = err instanceof FalloApi ? [err.error.mensaje, ...err.error.detalles.map((d) => d.problema)].join(' · ') : 'No se pudo guardar';
      setEstados((s) => ({ ...s, [fila.fila]: { estado: 'error', mensaje } }));
    }
  };

  const actualizar = async () => {
    detener.current = false;
    setTrabajando(true);
    const cola = listas.filter((r) => estados[r.f.fila]?.estado !== 'ok');
    let siguiente = 0;
    const trabajador = async () => {
      while (!detener.current && siguiente < cola.length) {
        const fila = cola[siguiente++]!;
        await actualizarFila(fila);
      }
    };
    await Promise.all(Array.from({ length: EN_PARALELO }, trabajador));
    setTrabajando(false);
  };

  const descargarErrores = async () => {
    const { default: escribir } = await import('write-excel-file/browser');
    const malas = revisadas
      .map(({ f, equipo }) => ({
        f,
        motivo:
          f.errores.join(' · ') ||
          (!equipo ? 'No hay ningún equipo con ese serial o código' : '') ||
          (estados[f.fila]?.estado === 'error' ? (estados[f.fila] as { mensaje: string }).mensaje : ''),
      }))
      .filter((x) => x.motivo);
    await escribir(
      [
        {
          sheet: 'Por corregir',
          data: [
            [...COLUMNAS_ACTUALIZAR.map((c) => c.titulo), 'Fila en el archivo', 'Qué corregir'].map((t) => ({ value: t, ...ENCABEZADO })),
            ...malas.map(({ f, motivo }) => [
              f.serial,
              ...COLUMNAS_ACTUALIZAR.slice(1).map((c) => (f.cambios[c.clave as keyof typeof f.cambios] ?? null) as string | number | null),
              f.fila,
              motivo,
            ]),
          ],
          columns: [{ width: 22 }, { width: 18 }, { width: 14 }, { width: 14 }, { width: 18 }, { width: 10 }, { width: 70 }],
        },
      ],
      {},
    ).toFile('actualizar-equipos-por-corregir.xlsx');
  };

  const fallidas = cuenta('error');
  return (
    <Pagina
      titulo="Actualizar datos de equipos desde Excel"
      descripcion="Complete de una vez la fecha de fabricación, la vida útil, el valor o la garantía de los equipos que ya están en el sistema."
      volver={{ a: '/inventario', texto: 'Equipos' }}
    >
      <ol className="pasos-importar">
        <li>
          <h2>Descargue sus equipos</h2>
          <p>
            La hoja trae todos los equipos con sus datos actuales. Llene o corrija las <b>columnas azules</b> (fabricación, vida útil, valor y garantía); una
            celda vacía no cambia nada. No cambie el serial.
          </p>
          <Boton variante="secundario" icono="guias" onClick={() => void descargarHoja()} cargando={descargando !== null}>
            {descargando !== null ? `Preparando… ${cantidad(descargando)} equipos` : 'Descargar hoja de equipos'}
          </Boton>
        </li>
        <li>
          <h2>Suba el archivo lleno</h2>
          <label
            className={`zona-archivo ${arrastrando ? 'arrastrando' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setArrastrando(true);
            }}
            onDragLeave={() => setArrastrando(false)}
            onDrop={alSoltar}
          >
            <input
              ref={entrada}
              type="file"
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void leerArchivo(f);
              }}
              disabled={trabajando}
            />
            <Icono nombre="guias" tamano={28} />
            <span>
              <b>{archivo ?? 'Elija un archivo .xlsx o .csv'}</b>
              <span className="suave">{archivo ? 'Toque para elegir otro' : 'o arrástrelo aquí'}</span>
            </span>
          </label>
          {errorArchivo ? <Aviso tipo="error">{errorArchivo}</Aviso> : null}
        </li>
      </ol>

      {lectura ? (
        <Seccion titulo="Revise antes de actualizar">
          <div className="formulario">
            {lectura.problemas.map((p) => (
              <Aviso key={p} tipo={lectura.filas.length === 0 ? 'error' : 'atencion'}>
                {p}
              </Aviso>
            ))}
            {cargando !== null ? <p className="suave">Comparando con los datos actuales… {cantidad(cargando)} equipos</p> : null}
            {lectura.filas.length > 0 && actuales ? (
              <div className="resumen-importar">
                <p>
                  <b className="num">{cantidad(listas.length)}</b> {listas.length === 1 ? 'equipo con datos nuevos' : 'equipos con datos nuevos'}
                  {sinCambios.length > 0 ? (
                    <>
                      {' · '}
                      <b className="num">{cantidad(sinCambios.length)}</b> {sinCambios.length === 1 ? 'ya tiene' : 'ya tienen'} esos datos
                    </>
                  ) : null}
                  {noExisten.length > 0 ? (
                    <>
                      {' · '}
                      <b className="num" style={{ color: 'var(--peligro)' }}>
                        {cantidad(noExisten.length)}
                      </b>{' '}
                      {noExisten.length === 1 ? 'no existe' : 'no existen'} en el sistema
                    </>
                  ) : null}
                  {conErrores.length > 0 ? (
                    <>
                      {' · '}
                      <b className="num" style={{ color: 'var(--peligro)' }}>
                        {cantidad(conErrores.length)}
                      </b>{' '}
                      con errores
                    </>
                  ) : null}
                </p>
                {terminadas > 0 ? (
                  <p>
                    <b className="num">{cantidad(cuenta('ok'))}</b> actualizados
                    {fallidas > 0 ? (
                      <>
                        {' · '}
                        <b className="num" style={{ color: 'var(--peligro)' }}>
                          {cantidad(fallidas)}
                        </b>{' '}
                        no se pudieron actualizar
                      </>
                    ) : null}
                  </p>
                ) : null}
                <div className="acciones">
                  {trabajando ? (
                    <>
                      <span className="suave num">
                        {cantidad(terminadas)} de {cantidad(listas.length)}…
                      </span>
                      <Boton variante="secundario" onClick={() => (detener.current = true)}>
                        Detener
                      </Boton>
                    </>
                  ) : listas.some((r) => estados[r.f.fila]?.estado !== 'ok') ? (
                    <Boton onClick={() => void actualizar()}>
                      {terminadas > 0 ? 'Reintentar los que faltan' : `Actualizar ${cantidad(listas.length)} ${listas.length === 1 ? 'equipo' : 'equipos'}`}
                    </Boton>
                  ) : listas.length > 0 ? (
                    <Aviso tipo="exito">Listo: se actualizaron los equipos. Cada cambio quedó en el historial del equipo.</Aviso>
                  ) : null}
                  {conErrores.length > 0 || noExisten.length > 0 || fallidas > 0 ? (
                    <Boton variante="secundario" onClick={() => void descargarErrores()}>
                      Descargar filas por corregir
                    </Boton>
                  ) : null}
                </div>
              </div>
            ) : null}
            {actuales && visibles.length > 0 ? (
              <div className="tabla-envoltura">
                <table className="tabla">
                  <thead>
                    <tr>
                      <th className="derecha">Fila</th>
                      <th>Serial o código</th>
                      <th>Qué cambia</th>
                      <th>Resultado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibles.slice(0, 500).map(({ f, equipo, cambios }) => {
                      const st = estados[f.fila];
                      return (
                        <tr key={f.fila}>
                          <td className="derecha num suave">{f.fila}</td>
                          <td>
                            {equipo ? (
                              <Link className="serial" to={`/equipos/${equipo.id}`}>
                                {f.serial}
                              </Link>
                            ) : (
                              <span className="serial">{f.serial || '—'}</span>
                            )}
                            {equipo ? <span className="secundaria">{[equipo.tipoNombre, equipo.marca].filter(Boolean).join(' · ')}</span> : null}
                          </td>
                          <td>
                            {Object.entries(f.errores.length > 0 || !equipo ? f.cambios : cambios).map(([c, v]) => (
                              <span key={c} className="dato-cambio">
                                {NOMBRE_CAMPO_ACTUALIZABLE[c as keyof typeof NOMBRE_CAMPO_ACTUALIZABLE]}: <b>{mostrar(c, v)}</b>
                              </span>
                            ))}
                          </td>
                          <td className="estado-fila">
                            {f.errores.length > 0 ? (
                              <span className="texto-error">{f.errores.join(' · ')}</span>
                            ) : !equipo ? (
                              <span className="texto-error">No hay ningún equipo con ese serial o código</span>
                            ) : !st ? (
                              <span className="suave">Listo para actualizar</span>
                            ) : st.estado === 'enviando' ? (
                              <span className="suave">Guardando…</span>
                            ) : st.estado === 'ok' ? (
                              <Insignia clase="INSTALADO">Actualizado</Insignia>
                            ) : (
                              <span className="texto-error">{st.mensaje}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : null}
            {visibles.length > 500 ? <p className="suave">Se muestran las primeras 500 filas; las demás también se actualizan.</p> : null}
          </div>
        </Seccion>
      ) : null}
    </Pagina>
  );
}
