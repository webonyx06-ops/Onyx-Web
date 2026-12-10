# El Spa de tu Hogar · Alpha 0.4.4

Para desplegar y verificar este hotfix, usá `CONFIGURACION-PRODUCCION.md`.

Continuación del ZIP Alpha 0.3.0. Tienda en React/Vite, catálogo y pedidos en Firestore, autenticación de clientes en Firebase y servidor en Netlify Functions. El panel sigue en `/admi`, con otro proyecto de identidad. El logo conserva los mismos bytes.

## Núcleo de esta entrega

- Cotización del servidor previa al alta del pedido. Valida existencias, franja, promoción, importe y puntos. Si cambia la cotización, pide revisarla. Un reintento recupera el pedido ya registrado y conserva su cupo. WhatsApp prepara el mensaje y la confirmación sigue siendo manual.
- Dashboard con datos registrados, filtros de hasta 31 días, avisos, actividad y rankings. Los ingresos se calculan a partir de pedidos entregados y pagados de la fecha de alta seleccionada.
- Productos con alta, edición, duplicación, archivo reversible, marca, subcategoría, SKU, código de barras, stock mínimo, destacados y costos privados. Precio y stock por categoría con vista previa, control de revisiones y auditoría.
- Venta presencial por nombre, SKU o código de barras, total de servidor, medio de pago y asociación a cliente por correo. Comparte existencias, pedidos e historial de puntos con la tienda.
- Club Spa guarda el saldo y muestra los movimientos. Suma puntos por importe y unidad con compra mínima y tope opcionales. La acreditación online requiere entrega y pago.

## Archivos de operación

- `INSTALACION.md`: dependencias, configuración e integración.
- `ADMINISTRACION.md`: acceso privado y operación de Fernando.
- `MATRIZ.md`: 39 etapas originales, 10 mejoras y cobertura de etapas 40–51.
- `TEST-REPORT.txt`: verificaciones ejecutadas, entorno y pruebas pendientes.
- `AUDITORIA.md`: revisión de estructura, errores, limitaciones y ruta hacia Alpha 0.5.0.

Estado de entrega: 28 pruebas locales aprobadas y compilación de producción con Vite. Solo las dos APIs se encuentran en la carpeta de publicación de Netlify Functions. La integración con Firebase, Netlify y WhatsApp queda pendiente. No se desplegó ni se contrataron servicios.
