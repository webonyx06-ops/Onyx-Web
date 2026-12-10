# Auditoría técnica y pendientes

## Base revisada

Se extrajo el ZIP Alpha 0.3.0. Se revisaron la tienda React, la entrada de /admi, sus formularios, la API pública, la API privada, cotización, stock, puntos, configuración, reglas, pruebas y documentación. Firestore y Storage mantienen denegación por defecto del SDK cliente. Las funciones operan con Firebase Admin y aplican autorización de servidor. El acceso administrativo usa una sesión opaca distinta de los tokens de clientes, validación de origen en escrituras y cuenta de otro proyecto. Esto se inspeccionó y se ejercitó con dobles de prueba para las rutas comerciales; falta verificación con los servicios desplegados.

## Hallazgos

| Área | Resultado |
| --- | --- |
| Empaquetado | Alpha 0.3 sin lockfile ni dependencias instaladas. Se conserva la arquitectura JS/JSX. El compilador y las dependencias de Firebase quedan pendientes de resolución en un entorno con npm. |
| Checkout | Alpha 0.3 registraba desde un importe estimado en cliente. Ahora se obtiene una cotización en servidor y se vuelve a validar en la transacción. La pantalla de carrito conserva el estimado como referencia previa a la cotización. |
| Duplicación | El identificador online y el asociado a la caja son idempotentes para una misma clave. El carrito permite recuperar el enlace de un registro online si conservó la clave. Cambiar el carrito genera otra clave. Tras perder la sesión de caja o recargar, cotejá Pedidos antes de repetir una venta cuyo resultado es incierto. |
| Inventario | El pedido online reserva cupo al registrarse, descuenta stock al confirmarse y devuelve las unidades previamente descontadas al cancelar. La caja descuenta al asentar la venta. Las rutas comparten los mismos documentos. Falta probar concurrencia en Firestore. Los pedidos activos de Alpha 0.1 sin detalle de descuento requieren conciliación. |
| Puntos | El envío se excluye. Un pedido guarda los puntos calculados al registrarse. Se acreditan con entrega y pago; en caja el alta representa ambas condiciones. La devolución de puntos por un reembolso posterior a una venta completada sigue pendiente. |
| Precios y campañas | Se conservan precios promocionales programados de producto. Bulk revisa que la cotización previa siga vigente, guarda historial y evita que el precio base quede por debajo del promocional configurado. Faltan motor multicondición y combos. |
| Dashboard | Cada filtro forma una cohorte por fecha de registro en Buenos Aires y resume su estado actual. Los puntos se muestran por esos pedidos, no por fecha del movimiento. El total de clientes cuenta documentos de usuarios en Firestore, no cuentas nuevas de Firebase Auth sin actividad. Los indicadores de stock se calculan sobre la vista de hasta 500 productos. El reporte pide achicar el rango si supera 500 pedidos. |
| Seguridad y operación | Falta límite compartido de solicitudes en rutas comerciales públicas, expiración de cupos pendientes, revisión del despliegue y entorno de prueba con Firebase. La edición masiva incluye archivados de la categoría y se limita a 50. |
| UI y datos | Los módulos visibles del panel acceden a handlers existentes. El catálogo inicia vacío con una base vacía. El ZIP no incluye un catálogo de demostración. Los datos ficticios están confinados a pruebas. La lógica de importe estimado del carrito y cotización confirmada tienen propósitos separados; el servidor decide el importe final. Queda pendiente la revisión visual con navegador a 375 y 1440 px y ambos ajustes de movimiento. |
| Costos y fotos | Los costos quedan fuera del catálogo público y de la respuesta de un administrador sin permisos de superadministrador. Continúa el campo URL HTTPS de foto; la subida directa y las reglas específicas de Storage quedan pendientes. |
| Dependencias | Se inspeccionaron rangos declarados. `npm audit` requiere instalación y conexión a registro para verificar vulnerabilidades. |

## Etapas diferidas

- **44.** Variantes de stock/precio, sabores o fragancias como variantes independientes, tamaños y subida de fotos. Categorías, subcategorías y marcas son campos de catálogo, sin entidades ni edición de taxonomía independiente.
- **45.** Venta a granel. Diseñar unidades enteras de inventario (ml o g), conversión y redondeo de precio por presentación, cantidades decimales, cargos de envase y compatibilidad entre catálogo, caja y pedidos anteriores.
- **46.** Combos con cálculo por componentes y reglas de combinación. Los precios especiales programados de producto y su validación en servidor siguen disponibles.
- **47.** Premios, canjes y reservas de saldo, devoluciones, vencimientos, multiplicadores, campañas y reglas por producto/categoría.
- **48.** Telemetría de vistas y agregado al carrito, clientes recurrentes históricos, eventos de estado por fecha y estadísticas de premios. El flujo actual registra resultados reales de pedidos y caja.
- **49.** Cámara para códigos de barras, QR Club Spa, devoluciones de caja, cierre diario y control de proveedores. La caja admite un lector que escribe como teclado y termina con Enter, sujeto a prueba con el equipo del local.

## Secuencia para Alpha 0.5.0

1. Generar lockfile, compilar con npm y ejecutar la integración con Firestore y Auth de pruebas. Validar índices y concurrencia online/caja antes de usar el inventario con clientes.
2. Resolver caducidad de cupos, controles de tasa comerciales y paginación. Probar pedidos antiguos y escenarios de cancelación.
3. Implementar unidades de granel y stock compartido por variantes. Sobre ese modelo, agregar combos con componentes transaccionales.
4. Implementar reservas de Club Spa y devoluciones, y completar pruebas antes de habilitar canjes. Recuperar los textos originales completos de las etapas 21–38 para cotejar requisitos finos.
