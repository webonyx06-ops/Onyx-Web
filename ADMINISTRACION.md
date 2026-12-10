# Etapa 39 · Panel privado

## Operación comercial en Alpha 0.4.0

- **Dashboard.** Consultá pendientes, actividad, existencias y facturación registrada. En el gráfico, la fecha corresponde al alta del pedido. Los ingresos solo cuentan pedidos entregados y pagados.
- **Productos.** Cargá precio, stock y stock mínimo. Podés duplicar la ficha como borrador inactivo y archivar desmarcando su visibilidad. El costo privado es editable por el superadministrador. Para fotos, ingresá una URL HTTPS.
- **Edición por categoría.** Elegí la acción de precio o stock. Un porcentaje positivo aumenta el precio y uno negativo lo reduce. Revisá todos los cambios y confirmalos. Si otro usuario cambió un producto desde la vista previa, volvé a generarla. El lote abarca hasta 50 productos, incluidos archivados de la categoría.
- **Pedidos.** Revisá el mensaje de WhatsApp, marcá el contacto si corresponde y confirmá en el panel. El stock se descuenta al confirmar. La cuenta del cliente acredita puntos al registrar el pago y la entrega. La lista de preparación se puede abrir desde Pedidos.
- **Venta presencial.** Buscá por nombre, SKU o código. Un lector que escribe como teclado puede completar la búsqueda y pulsar Enter. Indicá correo del cliente si querés vincular la venta a su cuenta, elegí el medio de pago, revisá la cotización y registrá una vez cobrado. La venta aparece en Pedidos y afecta el stock de la tienda.
- **Configuración.** Los puntos por importe y por unidad son acumulativos. La compra mínima y el tope de puntos usan cero para quedar desactivados. Los cambios de reglas se aplican a cotizaciones nuevas.

La tienda pública y Mi Cuenta mantienen la autenticación de clientes. La pantalla administrativa se abre escribiendo `/admi` en el mismo dominio. Los enlaces públicos no llevan al panel. La respuesta de Netlify para la ruta incluye `X-Robots-Tag: noindex, nofollow, noarchive` y no hay sitemap con esa ruta. Si se incorpora un sitemap, agregá solo URLs públicas.

## Alta de Fernando en un entorno privado

1. Configurá un segundo proyecto Firebase exclusivamente para Authentication administrativa y habilitá correo y contraseña. El código comprueba que sea distinto del proyecto comercial. Los documentos privados de sesiones, cuentas y auditoría se guardan en el Firestore comercial y solo los consulta el servidor.
2. Configurá `FIREBASE_SERVICE_ACCOUNT_JSON`, `ADMIN_FIREBASE_SERVICE_ACCOUNT_JSON` y `ADMIN_FIREBASE_API_KEY` en el entorno privado de las funciones. `ADMIN_ORIGIN` debe ser el origen HTTPS exacto desde el que se usa el panel, sin barra final. La cookie de sesión requiere HTTPS, también para las pruebas en navegador. Usá un entorno privado con acceso restringido durante el alta.
3. Para habilitar el segundo factor, generá una clave aleatoria independiente con `node --input-type=module -e "import { randomBytes } from 'node:crypto'; console.log(randomBytes(32).toString('hex'))"` y guardala como secreto `ADMIN_TOTP_KEY`. Mantené la clave estable mientras haya cuentas enroladas. La aplicación la usa para cifrar las claves TOTP guardadas en Firestore.
4. Con las credenciales de servicio configuradas en tu entorno local privado, ejecutá en PowerShell 7:

   ```powershell
   Read-Host -MaskInput 'Contraseña inicial de Fernando' | node --env-file=.env.local scripts/admin.js
   ```

   El script lee la entrada enmascarada y crea la cuenta de Fernando con rol de superadministrador. Nunca pongas el valor literal en el comando, en el código ni en el archivo de entorno.
5. Ingresá como `Fernando` en el entorno privado e ingresá una contraseña nueva única de al menos 14 caracteres. El servidor permite cambiar la contraseña y cerrar sesión durante el primer ingreso, y bloquea las operaciones comerciales hasta completar el cambio. Tras guardarla, entrá de nuevo con la contraseña nueva.
6. Antes de abrir el entorno de producción al público, verificá la cuenta de ese entorno con `node --env-file=.env.local scripts/admin.js --check-ready`. Este control operativo devuelve un error si no se completó el cambio. Para aplicarlo en una canalización de publicación, ejecutalo como verificación previa usando los secretos de ese entorno. El ZIP no activa despliegues ni modifica Firebase o Netlify.

## Sesiones y auditoría

- Cinco intentos permitidos por ventana de 15 minutos para una cuenta. Una autenticación válida limpia su ventana. Los nombres desconocidos comparten un límite independiente. Una persona que conozca el nombre de la cuenta puede ocasionar un bloqueo temporal enviando intentos fallidos.
- Cookie opaca `Secure`, `HttpOnly` y `SameSite=Strict`. La sesión termina a los 20 minutos sin operaciones autenticadas o tras ocho horas desde el ingreso. Consultar en segundo plano si la sesión sigue vigente no extiende su duración. Las operaciones de escritura verifican el origen.
- Para retirar acceso mediante operación privada de servidor, marcá `active: false` en el registro correspondiente de `adminAccounts` y deshabilitá su identidad en Firebase administrativo. Cambiar la contraseña o activar TOTP invalida las sesiones previas.
- El superadministrador puede consultar hasta 50 accesos y 50 acciones. Firestore conserva los registros. Para depurar sesiones vencidas automáticamente en el entorno, configurá TTL sobre `adminSessions.purgeAt`; la expiración de acceso ya se aplica en servidor.
- Para activar TOTP desde Seguridad, agregá la clave a una app de autenticación, confirmá con un código y volvé a iniciar sesión con contraseña y un código nuevo. Si se pierde el dispositivo o la clave del servidor, la recuperación requiere el operador de confianza de Firebase. No se incluyen códigos de recuperación ni altas de otros administradores desde el panel.
- Los permisos administrativos de Alpha 0.2 en las cuentas de clientes ya no habilitan el panel. Productos, pedidos y registros previos se mantienen en sus colecciones. Fernando tiene acceso a los módulos ya implementados. Las funciones comerciales aún pendientes y los permisos personalizados conservan su estado de pendientes.
