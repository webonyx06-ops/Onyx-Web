# Registro de cambios

## 0.4.4-alpha

- Origen administrativo HTTPS único, validación contra la URL real de la solicitud y política de referencia que conserva el origen en solicitudes del propio sitio.
- Referencias de error del catálogo y estado separado de conexión fallida. Manual de configuración para producción.
- 31 pruebas y compilación local aprobadas. Catálogo probado con Firestore real desde la función local. Deploy y acceso real pendientes.

## 0.4.3-alpha

- La carpeta de publicación de Netlify Functions contiene solo las dos entradas HTTP. Los nueve módulos internos que Netlify intentaba publicar como funciones quedaron fuera del descubrimiento.
- Compilación local y 28 pruebas aprobadas. Publicación real pendiente.

## 0.4.2-alpha

- Las APIs pública y administrativa usan el formato actual de Netlify Functions. Se mantienen las rutas de la tienda y del panel y se elimina la dependencia del límite de 4 KB del modo Lambda compatible.
- Compilación local y 27 pruebas aprobadas, incluidas solicitudes y respuestas HTTP con cookie administrativa. Publicación real pendiente.

## 0.4.1-alpha

- La tienda carga los cuatro campos públicos de Firebase desde `/api/firebase-config` al abrirse. Vite ya no incorpora la clave web del proyecto en su salida de compilación.
- El endpoint publica solo configuración de la app web comercial. Las credenciales administrativas y de cuentas de servicio se quedan en el servidor.
- Compilación de producción local aprobada y 26 pruebas aprobadas. Se incluye el lockfile de las dependencias instaladas. La verificación en Netlify queda pendiente.

## 0.4.0-alpha

- Cotización del pedido en servidor, confirmación del importe, recuperación del enlace y movimientos de puntos en la cuenta.
- Dashboard en /admi con navegación por módulos, avisos, actividad, filtros y rankings.
- Datos adicionales de producto, duplicación y edición por categoría con vista previa y auditoría.
- Registro de venta presencial con stock e historial comunes a la tienda.
- Club Spa suma puntos por unidades, admite compra mínima y tope.
- Auditoría del proyecto, matriz completa de 39 etapas, manuales, pendientes y 25 pruebas locales.

## 0.3.0-alpha · Etapa 39

- Panel y pantalla de ingreso separados en `/admi`. La tienda y Mi Cuenta no muestran accesos administrativos.
- Usuarios administrativos verificados por Firebase Authentication en un proyecto independiente. API privada con sesión de servidor, expiración, bloqueo temporal, cambio obligatorio de contraseña inicial y auditoría.
- Verificación opcional en dos pasos con aplicación TOTP. El superadministrador puede consultar los accesos y las acciones recientes.
- Alta de Fernando mediante el script de servidor y comprobación del cambio de contraseña previa a publicación. El archivo distribuido no contiene la contraseña.

## 0.2.0-alpha

- Carrito y pedidos por WhatsApp sobre la base de Alpha 0.1: validación de datos, cupos y precios en servidor; verificación de reintentos contra los datos originales de pedidos nuevos.
- Estado pendiente de confirmación tras registrar contacto, con confirmación manual desde el panel.
- Confirmación con descuento transaccional y registro de las unidades descontadas. Una cancelación posterior devuelve esas unidades. Las ediciones de producto comprueban que el stock y la revisión sigan vigentes.
- Validación de revocación de sesiones, permisos administrativos y filtrado explícito de campos públicos y de cuenta.
- Auditoría de cambios de estado, stock, franjas y configuración. Historial de precios desde esta versión y lista imprimible de preparación.
- Doce pruebas unitarias pasaron con Node.js 24. La compilación y la integración requieren verificación adicional.

## 0.1.0 Alpha

Base inicial con catálogo, carrito persistente, pedidos por WhatsApp, autenticación, administración básica, franjas y Club Spa parcial. Ocho pruebas unitarias registradas en el informe original.
