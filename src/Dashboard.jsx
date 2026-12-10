import React, { useEffect, useState } from 'react';
import { money } from '../netlify/functions/domain.js';
import { status } from './order-status.js';

export function Dashboard({ api, products, run, navigate }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const load = (query = '') => {
    setLoading(true);
    return run(async () => {
      setReport(await api('metrics' + query));
    }).finally(() => setLoading(false));
  };
  useEffect(() => { void load(); }, []);
  const tracked = products.filter(product => product.active && product.trackStock);
  const depleted = tracked.filter(product => product.stock === 0);
  const low = tracked.filter(product => product.stock > 0 && product.stock <= (product.minimumStock ?? 0));
  const m = report?.metrics;
  const max = Math.max(1, ...(m?.days.map(day => day.revenue) || []));
  return <>
    <h1>Dashboard</h1>
    {loading && <p role="status">Cargando datos comerciales…</p>}
    {report && <>
      <dl className="dashboard-numbers">
        <div><dt>Pedidos pendientes</dt><dd>{report.pending}</dd></div>
        <div><dt>Pedidos de hoy</dt><dd>{report.todayOrders}</dd></div>
        <div><dt>Registros de clientes en tienda</dt><dd>{report.profiles}</dd></div>
        <div><dt>Agotados en la vista</dt><dd>{depleted.length}</dd></div>
        <div><dt>Stock bajo en la vista</dt><dd>{low.length}</dd></div>
      </dl>
      <div className="admin-actions">
        <button onClick={() => navigate('orders')}>Gestionar pedidos</button>
        <button onClick={() => navigate('products')}>Gestionar productos</button>
      </div>
      <section>
        <h2>Pedidos y avisos</h2>
        {report.recent.length ? <ul>{report.recent.map(order => <li key={order.id}>{order.id} · {status[order.status]}</li>)}</ul>
          : <p>No hay pedidos pendientes.</p>}
        {(depleted.length > 0 || low.length > 0) && <p>Revisá inventario: {[...depleted, ...low].slice(0, 5).map(product => product.name).join(', ')}.</p>}
      </section>
      <section>
        <h2>Ventas por fecha de pedido</h2>
        <form className="filters" onSubmit={event => {
          event.preventDefault();
          const query = new URLSearchParams(new FormData(event.currentTarget));
          void load('?' + query);
        }}>
          <label>Desde <input name="from" type="date" defaultValue={report.from} max={report.today} required /></label>
          <label>Hasta <input name="to" type="date" defaultValue={report.to} max={report.today} required /></label>
          <button disabled={loading}>Aplicar fechas</button>
        </form>
        {report.partial ? <p>Hay más de 500 pedidos en el rango. Elegí un período más corto para calcular todos los totales.</p> :
          m?.registered ? <>
            <dl className="dashboard-numbers">
              <div><dt>Registrados</dt><dd>{m.registered}</dd></div>
              <div><dt>Confirmados o posteriores</dt><dd>{m.confirmed}</dd></div>
              <div><dt>Pagados</dt><dd>{m.paid}</dd></div>
              <div><dt>Entregados</dt><dd>{m.delivered}</dd></div>
              <div><dt>Ventas entregadas y pagadas</dt><dd>{m.completed}</dd></div>
              <div><dt>Facturación registrada</dt><dd>{money(m.revenue)}</dd></div>
              <div><dt>Ticket promedio</dt><dd>{money(m.average)}</dd></div>
              <div><dt>Unidades vendidas</dt><dd>{m.units}</dd></div>
              <div><dt>Clientes recurrentes en el rango</dt><dd>{m.returning}</dd></div>
              <div><dt>Puntos acreditados en estos pedidos</dt><dd>{m.issued}</dd></div>
            </dl>
            <h3>Facturación por día de pedido</h3>
            <ol className="dashboard-chart">{m.days.map(day => <li key={day.day}>
              <span>{day.day} · {day.orders} pedidos</span><meter min="0" max={max} value={day.revenue} aria-label={'Facturación del ' + day.day} /><span>{money(day.revenue)}</span>
            </li>)}</ol>
            <h3>Productos vendidos</h3>
            {m.topProducts.length ? <ol>{m.topProducts.map(product => <li key={product.id}>{product.name} · {product.units} unidades</li>)}</ol> : <p>Todavía no hay ventas entregadas y pagadas en el rango.</p>}
            <h3>Horarios solicitados</h3>
            {m.topSlots.length ? <ol>{m.topSlots.map(([slot, count]) => <li key={slot}>{slot} · {count} pedidos</li>)}</ol> : <p>No hay horarios para mostrar.</p>}
          </> : <p>No hay pedidos registrados en el rango elegido.</p>}
      </section>
      <section>
        <h2>Actividad reciente</h2>
        {report.activity.length ? <ul>{report.activity.map((log, index) => <li key={log.at + '-' + index}>
          {new Date(log.at).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })} · {({ product: 'Producto actualizado', 'bulk-products': 'Edición masiva', status: 'Pedido actualizado', 'stock-order': 'Movimiento de stock', slot: 'Franja creada', settings: 'Configuración actualizada' })[log.action] || log.action}
        </li>)}</ul> : <p>No hay actividad registrada.</p>}
      </section>
    </>}
  </>;
}
