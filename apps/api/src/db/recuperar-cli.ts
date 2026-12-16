// Uso: `pnpm --filter @egt/api recuperar-admin` en el servidor donde están los
// datos (con DATABASE_URL apuntando a la base). Genera una contraseña temporal
// para la cuenta principal cuando nadie la recuerda. En el programa de
// escritorio se hace desde el menú Archivo → Recuperar acceso del administrador.
import { recuperarCuentaPrincipal } from '../auth/servicio.ts';
import { cargarConfiguracion } from '../configuracion.ts';
import { conectar } from './cliente.ts';

const config = cargarConfiguracion();
const conexion = await conectar(config.databaseUrl);
try {
  const { usuario, contrasenaTemporal } = await recuperarCuentaPrincipal(conexion.db);
  console.log(`Cuenta principal: ${usuario.correo}`);
  console.log(`Contraseña temporal: ${contrasenaTemporal}`);
  console.log('Entre con ella y cámbiela en Mi cuenta. Si el servidor está encendido y dice "demasiados intentos", reinícielo.');
} finally {
  await conexion.cerrar();
}
