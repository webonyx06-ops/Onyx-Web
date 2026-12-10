import { assert } from './domain.js';

export function businessDay(time = Date.now()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric', month: '2-digit', day: '2-digit' }).format(time);
}

export function reportRange(from, to, today = businessDay()) {
  const start = from || today, end = to || today;
  const date = value => {
    assert(/^\d{4}-\d{2}-\d{2}$/.test(value), 'Fecha inválida');
    const time = Date.parse(value + 'T00:00:00-03:00');
    assert(Number.isFinite(time) && businessDay(time) === value, 'Fecha inválida');
    return time;
  };
  const begin = date(start), last = date(end);
  assert(last >= begin && last - begin < 31 * 86_400_000 && end <= today, 'Elegí un rango de hasta 31 días sin fechas futuras');
  return { from: start, to: end, begin, until: last + 86_400_000 };
}

export function salesMetrics(orders) {
  const metrics = { registered: 0, pending: 0, confirmed: 0, paid: 0, delivered: 0, completed: 0,
    revenue: 0, units: 0, issued: 0, returning: 0 };
  const products = new Map(), customers = new Map(), slots = new Map(), days = new Map();
  for (const order of orders) {
    metrics.registered++;
    const day = businessDay(order.created);
    const daily = days.get(day) || { day, orders: 0, revenue: 0 };
    daily.orders++;
    days.set(day, daily);
    if (['pending', 'contacted'].includes(order.status)) metrics.pending++;
    if (['confirmed', 'preparing', 'ready', 'shipping', 'delivered'].includes(order.status)) metrics.confirmed++;
    if (order.status !== 'cancelled' && order.paid) metrics.paid++;
    if (order.status === 'delivered') metrics.delivered++;
    if (order.credited) metrics.issued += order.points || 0;
    if (order.slotLabel && order.status !== 'cancelled') {
      slots.set(order.slotLabel, (slots.get(order.slotLabel) || 0) + 1);
    }
    if (order.status !== 'delivered' || !order.paid) continue;
    metrics.completed++;
    metrics.revenue += order.total;
    daily.revenue += order.total;
    if (order.uid) customers.set(order.uid, (customers.get(order.uid) || 0) + 1);
    for (const line of order.lines) {
      metrics.units += line.qty;
      const aggregate = products.get(line.id) || { id: line.id, name: line.name, units: 0 };
      aggregate.units += line.qty;
      products.set(line.id, aggregate);
    }
  }
  metrics.returning = [...customers.values()].filter(count => count > 1).length;
  metrics.average = metrics.completed ? Math.round(metrics.revenue / metrics.completed) : 0;
  return {
    ...metrics,
    days: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)),
    topProducts: [...products.values()].sort((a, b) => b.units - a.units).slice(0, 10),
    topSlots: [...slots].sort((a, b) => b[1] - a[1]).slice(0, 10),
  };
}
