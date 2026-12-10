# Configuración de producción · El Spa de tu Hogar

Versión Alpha 0.4.4. La tienda está en https://elspadetuhogar1.netlify.app/ y el panel en https://elspadetuhogar1.netlify.app/admi.

## Netlify

En el proyecto de la tienda, abrí **Project configuration → Environment variables**. Guardá los valores en el contexto **Production**. Si el plan permite elegir alcance, usá **Functions**. Si solo aparece **All scopes**, dejalo. Después de guardar, el siguiente despliegue toma los cambios.

| Variable | Valor u origen |
| --- | --- |
| `ADMIN_ORIGIN` | `https://elspadetuhogar1.netlify.app`. Pegá solo la URL, sin comillas ni `/admi`. |
| `VITE_FIREBASE_PROJECT_ID` | `el-spa-de-tu-hogar`. |
| `VITE_FIREBASE_AUTH_DOMAIN` | `el-spa-de-tu-hogar.firebaseapp.com`. |
| `VITE_FIREBASE_APP_ID` | `1:708065731960:web:ad70ffd417b47475e1148d` para la app Tienda web registrada. |
| `VITE_FIREBASE_API_KEY` | Valor `apiKey` en Firebase → proyecto Tienda → Configuración de proyecto → General → Tus apps → Tienda web → Config. Es un campo público de Firebase. |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | JSON completo de la cuenta de servicio nueva de **Tienda**, desde la primera llave hasta la última. En Netlify, marcá **Contains secret values**. El campo `project_id` del archivo debe ser `el-spa-de-tu-hogar`. |
| `ADMIN_FIREBASE_API_KEY` | Valor `apiKey` de la app web del proyecto **Admin**. Lo usa solo la función administrativa. |
| `ADMIN_FIREBASE_SERVICE_ACCOUNT_JSON` | JSON completo de la cuenta de servicio de **Admin**. Marcá **Contains secret values**. El campo `project_id` debe ser `el-spa-de-tu-hogar-admin`. |
| `ADMIN_TOTP_KEY` | Opcional. Si después activás el segundo factor, seguí el procedimiento de `ADMINISTRACION.md`. Fernando tiene TOTP desactivado al momento de la revisión. |
| `SECRETS_SCAN_SMART_DETECTION_OMIT_VALUES` | Opcional. Solo el ejemplo del SDK que ya verificaste, si el escaneo lo sigue marcando. Mantené la detección activa. |

Para las dos variables JSON, copiá desde los archivos descargados por Firebase. Conservá los caracteres \n dentro de `private_key` tal como están en el archivo. Evitá pegar texto formateado que contenga entidades como `&amp;#x20;`. Usá únicamente claves vigentes. Evitá subir credenciales a GitHub o enviarlas por chat.

## Firebase

1. **Tienda** (`el-spa-de-tu-hogar`). En **Authentication → Método de acceso**, dejá habilitado **Correo electrónico/contraseña**. Activá **Google** solo si vas a ofrecer ese ingreso. En **Authentication → Configuración → Dominios autorizados**, agregá `elspadetuhogar1.netlify.app`, sin `https://` ni rutas. La consulta de configuración del proyecto confirmó que el dominio aún no figuraba.
2. **Admin** (`el-spa-de-tu-hogar-admin`). Conservá habilitado **Correo electrónico/contraseña**. El panel inicia sesión desde el servidor. Su comprobación del dominio se hace con `ADMIN_ORIGIN`. La lista de dominios autorizados de Firebase en este proyecto no interviene en ese flujo.
3. **Firestore en Tienda**. Abrí **Firestore Database → Reglas** y comprobá que estén publicadas las reglas de `firestore.rules`. El navegador no necesita acceso directo. En **Índices → Manuales**, confirmá los índices `orders` (`uid` ascendente, `created` descendente) y `ledger` (`uid` ascendente, `at` descendente). Ambos usan alcance **Colección**. La consulta con la cuenta de servicio de Tienda funciona y devuelve cero productos activos y cero turnos disponibles. La API de reglas no devolvió una publicación de Firestore, por lo que queda verificarla en la consola.
4. **Storage**. La consulta del proyecto Tienda mostró cero buckets. Esta versión usa URL HTTPS para las fotos. Podés dejar Storage sin activar. Si lo activás más adelante, aplicá `storage.rules` antes de habilitar un flujo de carga.

## Fernando

La consulta de Firebase confirmó que Fernando existe, está habilitado, es superadministrador, no tiene TOTP y debe cambiar su contraseña inicial. Usá la contraseña temporal que elegiste al darlo de alta. La pantalla permite iniciar sesión dejando el código de seis dígitos vacío. El servidor exige una contraseña nueva de al menos 14 caracteres antes de permitir el dashboard. Volvé a iniciar sesión después de cambiarla.

Si necesitás crear la cuenta en otro entorno, usá `scripts/admin.js` según `ADMINISTRACION.md`, mediante entrada enmascarada. En el entorno actual ya existe. Evitá repetir el alta o incluir la contraseña en el código o en las variables de Netlify.

## Comprobación posterior al deploy

1. Subí el contenido del ZIP al mismo repositorio. Incluí `netlify.toml`, `netlify/endpoints` y `netlify/functions`. El log debe mostrar `functionsDirectory` terminado en `/netlify/endpoints`.
2. Abrí https://elspadetuhogar1.netlify.app/api/catalog. Una respuesta JSON con `products: []` es un catálogo vacío. Un HTTP 503 devuelve una referencia para diagnosticar la conexión.
3. En https://elspadetuhogar1.netlify.app/admi, ingresá como Fernando, cambiá la contraseña temporal si corresponde, volvé a entrar y recargá el dashboard. La sesión usa una cookie segura y sigue activa al recargar.
4. Cargá un producto real y marcá **Visible en tienda**. Revisá el catálogo público desde otra pestaña. En las pruebas locales se verificó este flujo con una base simulada. La escritura y la visibilidad en producción quedan pendientes de esta prueba.
5. Ante un error, abrí **Netlify → Logs & Metrics → Functions** y mirá `api` para el catálogo o `admin-api` para el panel. Compartí solo la referencia y el código HTTP.

| Resultado | Qué revisar |
| --- | --- |
| `403 Origen inválido para el panel` | Abrí el dominio exacto de producción y revisá `ADMIN_ORIGIN`. La función exige coincidencia entre origen enviado por el navegador y origen de la solicitud. No acepta `null` ni dominios externos. |
| Log `ADMIN_ORIGIN_INVALID` | Volvé a pegar la URL exacta de la tabla. |
| `FIREBASE_SERVICE_ACCOUNT_JSON_MISSING` | La variable debe estar en el contexto Production y disponible para Functions. |
| `FIREBASE_SERVICE_ACCOUNT_JSON_INVALID_JSON` | Pegá el texto del archivo JSON original de Tienda. Revisá que incluya las dos llaves. |
| `FIREBASE_SERVICE_ACCOUNT_JSON_INVALID_ACCOUNT` | Comprobá que corresponde al proyecto Tienda y que es la cuenta de servicio válida. |
| `FIRESTORE_PERMISSION_DENIED` o `FIRESTORE_UNAUTHENTICATED` | Revisá la vigencia de la clave y los permisos de la cuenta de servicio sobre Firestore. |
| `FIRESTORE_NOT_FOUND` o `FIRESTORE_FAILED_PRECONDITION` | Revisá la base predeterminada y el proyecto. Si solo falla Mi Cuenta, comprobá ambos índices compuestos. |
| `CATALOG_UNAVAILABLE` | Buscá la línea `[store] catalog` en los logs de la función. La referencia pública evita mostrar detalles internos. |

## Resultado de la revisión

- Sitio publicado anterior al hotfix: el catálogo y la sesión administrativa devolvieron HTTP 500, y la solicitud con el origen exacto recibió HTTP 403. El documento del panel devolvía `Referrer-Policy: no-referrer`.
- Con el código corregido ejecutado localmente y el **Firestore real** de Tienda, el catálogo respondió HTTP 200 con cero productos activos y cero turnos disponibles.
- 31 pruebas locales aprobadas. La suite incluye origen, rechazo de solicitudes externas, inicio sin TOTP, rotación, invalidación de sesión, dashboard y aparición de un producto activo con datos simulados.
- Falta ver la referencia del error de catálogo desde el nuevo deploy y verificar el inicio de sesión real y la publicación de un producto desde el dashboard. El HTTP 500 anterior oculta la causa exacta de la configuración de Netlify. No se modificaron datos ni credenciales en Firebase durante la revisión.
