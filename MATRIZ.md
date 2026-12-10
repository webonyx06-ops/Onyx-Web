# Matriz de cumplimiento · Alpha 0.4.0

La primera columna de estado indica cobertura funcional sobre los requisitos recuperados. La evidencia indica la verificación alcanzada. Integración con dobles significa que se ejecutaron los handlers con Auth y Firestore en memoria. La categoría «Verificado en condiciones reales» no aplica a ningún requisito de esta entrega.

| Etapa | Cobertura | Evidencia o brecha |
| --- | --- | --- |
| 1. Identidad | Implementado | Logo con hash idéntico al original, identidad y contacto conservados. |
| 2. Infraestructura | Implementación parcial | Configuración Firebase y Netlify incluida. Instalación, build y servicios pendientes de verificar. |
| 3. Inicio | Implementación parcial | Catálogo, enlaces, banner, destacados priorizados y navegación. Faltan secciones configurables, reseñas y combos. |
| 4. Catálogo | Implementación parcial | Búsqueda, filtros básicos y metadatos. Variantes, relaciones y tolerancia de errores pendientes. |
| 5. Carrito | Implementación parcial | Persistencia y cotización en servidor verificadas con pruebas unitarias y de integración con dobles. Faltan premios y combos. |
| 6. WhatsApp | Implementado | Verificado mediante integración con dobles el alta antes del enlace, los reintentos y el mensaje. Abrir WhatsApp real queda pendiente. |
| 7. Entregas | Implementación parcial | Franjas futuras, cupos y envío verificados con dobles. Pendientes zonas, retiro, caducidad y reglas avanzadas. |
| 8. Registro | Implementación parcial | Google, correo, recuperación y verificación implementados. Faltan múltiples direcciones y controles avanzados de perfil. Auth real pendiente de verificación. |
| 9. Mi Cuenta | Implementación parcial | Perfil, historial, saldo y movimientos verificados con integración con dobles. Faltan favoritos, repetición de pedido y autogestión de privacidad. |
| 10. Administración | Implementación parcial | Permisos y dashboard de módulos existentes. Faltan módulos comerciales y permisos por operación personalizados. |
| 11. Pedidos | Implementación parcial | Estados, pago y preparación verificados mediante integración con dobles. Faltan edición auditada de líneas y gestión completa del historial. |
| 12. Inventario | Implementación parcial | Stock, devolución al cancelar, mínimo y cambios masivos. Verificado con dobles; concurrencia, CSV y flujos completos pendientes. |
| 13. Promociones | Implementación parcial | Precio especial programado verificado mediante pruebas unitarias. Motor configurable pendiente. |
| 14. Combos | No iniciado | Faltan modelado de componentes, cotización y movimientos. |
| 15. Club Spa | Implementación parcial | Puntos por importe y unidades, mínimo y tope verificados mediante pruebas unitarias. Campañas, vencimiento y reglas por rubro pendientes. |
| 16. Acreditación | Implementación parcial | Acreditación idempotente al pagar y entregar, verificada con dobles. Reembolsos y reversión posentrega pendientes. |
| 17. Premios | No iniciado | Faltan tienda, elegibilidad, canje y reservas. |
| 18. Reseñas | No iniciado | Faltan reseñas, moderación y validación de compras. |
| 19. Estadísticas | Implementación parcial | Métricas por alta de pedidos y caja verificadas con unitarias y dobles. Pendiente telemetría, exportación y métricas completas. |
| 20. Finanzas | Implementación parcial | Costo privado y facturación; faltan márgenes y dashboard financiero completo. |
| 21. Destacados y marketing | Implementación parcial | Marcas de destacados ordenan catálogo. Faltan bloques y orden comercial completo. |
| 22. Decoraciones | No iniciado | Sin administración temporal. |
| 23. Notificaciones | Implementación parcial | Avisos de pendientes e inventario en dashboard. Faltan avisos activos y canales. |
| 24. Clientes y CRM | Implementación parcial | Perfil y asociación por correo en ventas. Falta CRM y gestión integral de clientes. |
| 25. Favoritos y compra rápida | No iniciado | Sin módulo. |
| 26. Cupones | No iniciado | Sin módulo. |
| 27. Métodos de pago | Implementación parcial | Preferencia de pago online y registro de pago; caja asienta pagos presenciales. Faltan reglas y conciliación. |
| 28. Diseño y experiencia | Implementación parcial | Interfaz adaptable y navegación por módulos; falta prueba visual a 375 y 1440 px. |
| 29. PWA | No iniciado | Sin instalación ni servicio offline. |
| 30. Ubicación y contacto | Implementado | Dirección y enlaces comerciales inspeccionados. |
| 31. Posicionamiento | Implementación parcial | Metadatos base y noindex administrativo. Pendientes fichas SEO y sitemap público. |
| 32. Seguridad y privacidad | Implementación parcial | Reglas restrictivas, sesiones y controles unitarios. Faltan pruebas reales, retención, privacidad y límites comerciales. |
| 33. Auditoría y respaldo | Implementación parcial | Registros de stock, precios, acceso y operaciones. Backups y restauración pendientes. |
| 34. Configuración comercial | Implementación parcial | Banner, mínimos, envío, puntos, WhatsApp y política de invitados. Faltan módulos configurables adicionales. |
| 35. Rendimiento y costos | Implementación parcial | Consultas y vistas con topes. Pendientes paginación, mediciones, presupuesto y observabilidad. |
| 36. Pruebas | Implementación parcial | 25 pruebas ejecutadas, incluidos handlers con dobles. Pendientes pruebas con servicios reales y navegador. |
| 37. Prioridades | Implementación parcial | Se priorizó el núcleo, el dashboard y el inventario compartido. Continuación en Auditoría. |
| 38. Entrega | Implementación parcial | ZIP, código y documentación Alpha. Pendiente validación de producción. |
| 39. Acceso privado | Implementación parcial | Acceso exclusivo en /admi, doble factor opcional y controles unitarios. Alta real y verificación en Netlify pendientes. |

Los requisitos detallados de las etapas 21 a 38 deben cotejarse con el texto original completo. Se conserva su enumeración a partir del pedido de Alpha 0.4.0.

## Diez mejoras adicionales

| Mejora | Estado |
| --- | --- |
| Modo vendedor presencial | Implementación parcial. Caja con inventario compartido, cliente, pago y puntos; verificado con dobles. |
| Lector de códigos de barras | Implementación parcial. Campo para entrada manual o lectores que emulan teclado; equipo físico y cámara pendientes. |
| Club Spa con QR | No iniciado. |
| Recordatorios de reposición | No iniciado. |
| Catálogo compartible por producto | No iniciado. |
| Lista de preparación | Implementado en el panel. Impresión real pendiente. |
| Control de proveedores | No iniciado. |
| Cierre diario de caja | No iniciado. |
| Historial de precios | Verificado mediante integración con dobles el registro de cambios masivos. |
| Productos por litro | No iniciado. |

## Etapas 40 a 51

| Etapa | Cobertura |
| --- | --- |
| 40. Auditoría | Implementada mediante inspección local y documentada. |
| 41. Compilación e integración | Parcial. Transformación individual y pruebas con dobles. Build, auditoría de dependencias y emuladores bloqueados. |
| 42. Pedido integral | Parcial. Flujo de handlers verificado con dobles. Alta real, UI, apertura de WhatsApp y concurrencia siguen pendientes. |
| 43. Panel avanzado | Parcial. Módulos, métricas de pedidos, avisos y actividad; métricas de registro de Auth y notificaciones activas pendientes. |
| 44. Productos | Parcial. Edición, duplicación, archivo, datos adicionales y operaciones por categoría. Taxonomías independientes, variantes y fotos pendientes. |
| 45. Granel | No iniciado. |
| 46. Combos y promociones | Parcial. Se preservan las promociones programadas de producto; combos y motor multicondición pendientes. |
| 47. Club Spa | Parcial. Cálculo, saldo, historial y acreditación online/caja. Premios y campañas pendientes. |
| 48. Estadísticas | Parcial. Filtros, facturación registrada, rankings y actividad sobre datos del servidor; telemetría y métricas completas pendientes. |
| 49. Ventas presenciales | Parcial. Núcleo integrado con inventario. Equipo de lectura, QR, devoluciones y cierre pendientes. |
| 50. Requisitos | Implementado el registro de la enumeración y las diez mejoras en esta matriz. |
| 51. Pruebas y entrega | Parcial. ZIP y documentación, 25 pruebas; integración real y compilación pendientes. |
