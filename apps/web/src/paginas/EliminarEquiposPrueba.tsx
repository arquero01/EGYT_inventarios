import { useState, type FormEvent } from 'react';
import { NOMBRE_ESTADO, NOMBRE_TIPO_EQUIPO, type EstadoEquipo, type TipoEquipo } from '@egt/domain';
import { pedir } from '../api.ts';
import { cantidad } from '../formato.ts';
import { useFormulario, useLectura } from '../ganchos.ts';
import { Area, Aviso, Boton, Campo, ErrorFormulario, Lectura, Pagina, Seccion } from '../ui/componentes.tsx';

/**
 * Herramienta de desarrollador (programa de escritorio → Archivo →
 * Herramientas de desarrollador). Borra por completo equipos de prueba, como
 * si nunca se hubieran ingresado. El servidor solo la atiende a un
 * administrador en el mismo computador; no aparece en el menú.
 */

interface Revision {
  noEncontrados: string[];
  equipos: {
    id: string;
    serial: string;
    tipo: TipoEquipo;
    marca: string | null;
    modelo: string | null;
    estado: EstadoEquipo;
    lugar: string | null;
    fechaIngreso: string;
    eventos: number;
    guias: string[];
    usuarios: string[];
  }[];
}

interface Resultado {
  equipos: string[];
  noEncontrados: string[];
  eventos: number;
  instalaciones: number;
  guias: string[];
  renglonesGuia: number;
  facturas: number;
  usuariosFinales: number;
  operaciones: number;
}

export function EliminarEquiposPrueba() {
  const permiso = useLectura<{ disponible: boolean }>('/desarrollador');
  return (
    <Pagina titulo="Eliminar equipos de prueba" descripcion="Herramienta de desarrollador: borra equipos como si nunca se hubieran ingresado.">
      <Lectura estado={permiso}>
        {(p) =>
          p.disponible ? (
            <Herramienta />
          ) : (
            <Aviso tipo="atencion">
              Esta herramienta solo funciona en el computador donde está instalado el programa, con una cuenta de administrador. Ábrala desde el menú{' '}
              <b>Archivo → Herramientas de desarrollador → Eliminar equipos de prueba</b>.
            </Aviso>
          )
        }
      </Lectura>
    </Pagina>
  );
}

function Herramienta() {
  const [texto, setTexto] = useState('');
  const [revision, setRevision] = useState<{ texto: string; datos: Revision } | null>(null);
  const [confirmacion, setConfirmacion] = useState('');
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const f = useFormulario();
  const vigente = revision && revision.texto === texto ? revision.datos : null;

  const revisar = async (ev: FormEvent) => {
    ev.preventDefault();
    setResultado(null);
    setConfirmacion('');
    const r = await f.ejecutar(() => pedir<Revision>('POST', '/desarrollador/eliminar-equipos/revisar', { seriales: texto }));
    setRevision(r ? { texto, datos: r } : null);
  };

  const eliminar = async (ev: FormEvent) => {
    ev.preventDefault();
    if (confirmacion.trim().toUpperCase() !== 'ELIMINAR') {
      f.limpiar();
      f.fijarError('confirmacion', 'Escriba ELIMINAR para confirmar');
      return;
    }
    const r = await f.ejecutar(() => pedir<Resultado>('POST', '/desarrollador/eliminar-equipos', { seriales: texto, confirmacion }));
    if (r) {
      setResultado(r);
      setRevision(null);
      setTexto('');
      setConfirmacion('');
    }
  };

  return (
    <>
      {resultado ? (
        <Aviso tipo="exito">{frase(resultado)}</Aviso>
      ) : null}

      <Seccion titulo="1. Seriales de los equipos de prueba">
        <form onSubmit={revisar} noValidate>
          <Area
            etiqueta="Seriales"
            valor={texto}
            alCambiar={setTexto}
            marcador={'EGT-PAN-000123\nJK-PRUEBA-01\n…'}
            ayuda="Uno por renglón. Puede pegar una columna de Excel. También sirve el serial del fabricante."
            error={f.errorDe('seriales')}
          />
          <Boton tipo="submit" variante="secundario" cargando={f.enviando && !vigente} disabled={!texto.trim()}>
            Revisar
          </Boton>
        </form>
      </Seccion>

      {vigente ? (
        <Seccion titulo="2. Revise lo que se va a borrar">
          {vigente.noEncontrados.length ? (
            <Aviso tipo="atencion">
              No existen en el sistema ({cantidad(vigente.noEncontrados.length)}): {vigente.noEncontrados.join(', ')}
            </Aviso>
          ) : null}
          {vigente.equipos.length === 0 ? (
            <Aviso tipo="info">Ninguno de esos seriales está en el sistema: no hay nada que borrar.</Aviso>
          ) : (
            <>
              <div className="tabla-envoltura">
                <table className="tabla">
                  <thead>
                    <tr>
                      <th>Serial</th>
                      <th>Equipo</th>
                      <th>Estado</th>
                      <th>Dónde está</th>
                      <th className="derecha">Historial</th>
                      <th>Guías</th>
                      <th>Instalado a</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vigente.equipos.map((e) => (
                      <tr key={e.id}>
                        <td className="serial">{e.serial}</td>
                        <td>{[NOMBRE_TIPO_EQUIPO[e.tipo], e.marca, e.modelo].filter(Boolean).join(' ')}</td>
                        <td>{NOMBRE_ESTADO[e.estado]}</td>
                        <td>{e.lugar ?? '—'}</td>
                        <td className="derecha num">{cantidad(e.eventos)}</td>
                        <td>{e.guias.join(', ') || '—'}</td>
                        <td>{e.usuarios.join(', ') || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Aviso tipo="atencion">
                Se {vigente.equipos.length === 1 ? 'borrará este equipo' : `borrarán estos ${cantidad(vigente.equipos.length)} equipos`} con todo su historial, sus instalaciones y sus renglones en las guías. También
                se borran las guías, facturas y usuarios finales que se queden sin equipos. <b>No se puede deshacer</b> (solo restaurando una copia de
                seguridad).
              </Aviso>
              <form className="confirmar-eliminacion" onSubmit={eliminar} noValidate>
                <Campo
                  etiqueta="Para confirmar, escriba ELIMINAR"
                  valor={confirmacion}
                  alCambiar={setConfirmacion}
                  autocompletar="off"
                  error={f.errorDe('confirmacion')}
                />
                <Boton tipo="submit" variante="peligro" cargando={f.enviando}>
                  Eliminar {n(vigente.equipos.length, 'equipo', 'equipos')} definitivamente
                </Boton>
              </form>
            </>
          )}
        </Seccion>
      ) : null}

      <ErrorFormulario mensaje={f.mensaje} errores={f.errores} visibles={['seriales', 'confirmacion']} />
    </>
  );
}

const n = (k: number, uno: string, varios: string) => `${cantidad(k)} ${k === 1 ? uno : varios}`;

/** «Se eliminaron 2 equipos con 3 registros de historial, 1 guía que quedó vacía (DES-000001)…» */
function frase(r: Resultado) {
  const partes = [
    r.instalaciones ? n(r.instalaciones, 'instalación', 'instalaciones') : null,
    r.guias.length ? `${n(r.guias.length, 'guía que quedó vacía', 'guías que quedaron vacías')} (${r.guias.join(', ')})` : null,
    r.facturas ? n(r.facturas, 'factura sin equipos', 'facturas sin equipos') : null,
    r.usuariosFinales ? n(r.usuariosFinales, 'usuario final sin equipos', 'usuarios finales sin equipos') : null,
  ].filter(Boolean);
  const inicio = `Se ${r.equipos.length === 1 ? 'eliminó' : 'eliminaron'} ${n(r.equipos.length, 'equipo', 'equipos')} con ${n(r.eventos, 'registro', 'registros')} de historial`;
  const lista = partes.length ? `${inicio}, ${partes.slice(0, -1).join(', ')}${partes.length > 1 ? ' y ' : ''}${partes.at(-1)}` : inicio;
  return `${lista}. Ya no aparecen en ninguna parte del sistema.`;
}
