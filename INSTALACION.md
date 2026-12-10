# Instalación y verificación de Alpha 0.4.0

## Dependencias

1. Instalá una distribución completa de Node.js 24 con npm. El comando `node --version` y `npm --version` debe funcionar desde una terminal nueva.
2. Extraé el ZIP. Desde la carpeta que trae `package.json`, ejecutá `npm ci` para instalar las versiones del lockfile incluido.
3. Ejecutá `npm test`, `npm run build` y `npm audit`. Los archivos de aplicación son JavaScript y JSX; TypeScript figura como dependencia original y el proyecto carece de fuentes TS y de una configuración de chequeo de tipos.

## Firebase y servidor de prueba

1. Usá proyectos Firebase privados de pruebas. En el comercial, configurá Firestore y activá correo/contraseña y Google. El segundo proyecto es para Authentication administrativa. Seguí `ADMINISTRACION.md` para el alta inicial, origen HTTPS y TOTP.
2. Copiá `.env.example` a `.env.local`. Los cuatro valores `VITE_FIREBASE_*` se conservan como variables de Netlify y deben estar disponibles para Functions. Si usás All scopes, ya están disponibles ahí. La tienda los obtiene cuando carga, a través de `/api/firebase-config`. Las dos cuentas de servicio y la clave de TOTP van exclusivamente en el entorno privado de las funciones. Mantené todos los secretos fuera del repositorio. Las reglas incluidas deniegan acceso directo a Firestore y Storage.
3. En el entorno de pruebas, aplicá los índices Firestore incluidos para historial de pedidos y movimientos de puntos. Si actualizás un proyecto existente, revisá las reglas antes de aplicarlas. Los datos de Alpha 0.3 se conservan; las colecciones ganan campos opcionales. Los pedidos iniciados por navegadores de una versión anterior necesitan actualizar la página para obtener una cotización compatible.
4. Verificá Netlify Functions con `npx netlify-cli dev`. Entrá desde un origen HTTPS que coincida con `ADMIN_ORIGIN` para comprobar la cookie privada. Vite solo no inicia la API. Si querés probar Firestore con el emulador, instalá Firebase CLI y su Java compatible, ejecutá `npx firebase-tools emulators:start --only firestore` y configurá `FIRESTORE_EMULATOR_HOST` en las funciones apuntando al emulador. Esta aplicación aún usa Firebase Authentication real de pruebas; el ingreso administrativo consulta Identity Toolkit y no está adaptado para el emulador de Auth.
5. Cargá productos y turnos de prueba, hacé un pedido por la tienda, comprobalo en `/admi` y recorré los casos de `TEST-REPORT.txt`. Probá con perfiles de cliente, administrador y superadministrador. Verificá el cambio obligatorio de contraseña antes de habilitar acceso público.

Configuración prevista para GitHub y Netlify: el comando de compilación y la carpeta pública están en `netlify.toml`. Si el escaneo ya reconoció como inofensivo el valor de ejemplo del SDK de Firebase, conservá solo esa excepción puntual. La clave web de Tienda ya no necesita una excepción para el archivo compilado. El proyecto conserva la restricción de publicación bajo autorización.
