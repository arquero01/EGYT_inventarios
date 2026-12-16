// Herramienta de desarrollador para un servidor (en el programa de escritorio
// se usa el menú Archivo → Herramientas de desarrollador). Borra por completo
// equipos de prueba, como si nunca se hubieran ingresado.
//
//   pnpm --filter @egt/api eliminar-equipos EGT-PAN-000001 EGT-BAT-000002          (solo muestra)
//   pnpm --filter @egt/api eliminar-equipos --confirmar EGT-PAN-000001 EGT-BAT-000002
//
// Haga antes una copia: pnpm --filter @egt/api respaldo
import { eliminarEquipos, leerSeriales, revisarEliminacion } from '../desarrollador/eliminarEquipos.ts';
import { cargarConfiguracion } from '../configuracion.ts';
import { conectar } from './cliente.ts';

const argumentos = process.argv.slice(2);
const confirmar = argumentos.includes('--confirmar');
const seriales = leerSeriales(argumentos.filter((a) => a !== '--confirmar').join('\n'));
if (seriales.length === 0) {
  console.log('Escriba los seriales de los equipos de prueba. Agregue --confirmar para borrarlos.');
  process.exit(1);
}

const config = cargarConfiguracion();
const conexion = await conectar(config.databaseUrl);
try {
  const r = await revisarEliminacion(conexion.db, seriales);
  for (const e of r.equipos) {
    console.log(`${e.serial}  ${e.tipo}  ${e.estado}  ${e.eventos} registros  guías: ${e.guias.join(', ') || '—'}  usuarios: ${e.usuarios.join(', ') || '—'}`);
  }
  if (r.noEncontrados.length) console.log(`No existen: ${r.noEncontrados.join(', ')}`);
  if (!confirmar) {
    console.log('\nNo se borró nada. Para borrarlos, repita el comando con --confirmar.');
  } else {
    const hecho = await eliminarEquipos(conexion.db, seriales);
    console.log(`\nEliminados ${hecho.equipos.length} equipos, ${hecho.eventos} registros de historial, ${hecho.instalaciones} instalaciones, ${hecho.guias.length} guías vacías, ${hecho.facturas} facturas, ${hecho.usuariosFinales} usuarios finales y ${hecho.operaciones} operaciones.`);
  }
} finally {
  await conexion.cerrar();
}
