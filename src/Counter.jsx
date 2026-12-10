import React, { useRef, useState } from 'react';
import { money } from '../netlify/functions/domain.js';

export function Counter({ products, api, run, reload }) {
  const [search, setSearch] = useState('');
  const [lines, setLines] = useState({});
  const [preview, setPreview] = useState(null);
  const [sale, setSale] = useState(null);
  const [busy, setBusy] = useState(false);
  const nonce = useRef(null);
  const locked = useRef(false);
  const active = products.filter(p => p.active);
  const term = search.trim().toLowerCase();
  const matches = term ? active.filter(p => [p.name, p.sku, p.barcode].some(v => v?.toLowerCase().includes(term))).slice(0, 12) : [];
  const change = (id, delta) => {
    if (locked.current) return;
    setPreview(null);
    setSale(null);
    setLines(previous => {
      const next = { ...previous };
      next[id] = Math.max(0, Math.min(100, (next[id] || 0) + delta));
      if (!next[id]) delete next[id];
      return next;
    });
  };
  return <section>
    <h1>Venta presencial</h1>
    {sale && <p role="status">Venta {sale.id} registrada por {money(sale.total)}. Puntos acreditados: {sale.points}.</p>}
    <form className="filters" onSubmit={event => {
      event.preventDefault();
      const exact = matches.filter(p => (p.barcode || '').toLowerCase() === term || (p.sku || '').toLowerCase() === term);
      const product = exact.length === 1 ? exact[0] : matches.length === 1 && exact.length === 0 ? matches[0] : null;
      if (product) { change(product.id, 1); setSearch(''); }
    }}>
      <label>Nombre, SKU o código de barras <input value={search} onChange={e => setSearch(e.target.value)} autoComplete="off" /></label>
      <button disabled={busy || !term}>Buscar y agregar coincidencia única</button>
    </form>
    {matches.map(p => <div className="line" key={p.id}><span>{p.name} · {p.trackStock ? p.stock + ' en stock' : 'Stock sin control'}</span>
      <button disabled={busy} onClick={() => change(p.id, 1)}>Agregar</button></div>)}
    {term && !matches.length && <p>No hay coincidencias en los productos cargados en el panel.</p>}
    {Object.entries(lines).map(([id, qty]) => <div className="line" key={id}>
      <span>{products.find(p => p.id === id)?.name || id} · {qty}</span>
      <button disabled={busy} onClick={() => change(id, -1)}>Quitar una unidad</button>
      <button disabled={busy} onClick={() => change(id, 1)}>Sumar una unidad</button>
    </div>)}
    <form className="panel" onChange={() => setPreview(null)} onSubmit={async event => {
      event.preventDefault();
      if (locked.current) return;
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      const form = event.currentTarget;
      const payload = { ...fields, lines: Object.entries(lines).map(([id, qty]) => ({ id, qty })) };
      nonce.current ||= crypto.randomUUID();
      locked.current = true;
      setBusy(true);
      try {
        await run(async () => {
          if (!preview) {
            setPreview(await api('counter-preview', { ...payload, nonce: nonce.current }));
            return;
          }
          try {
            const next = await api('counter-register', { ...payload, nonce: nonce.current, previewId: preview.previewId });
            setSale(next);
            nonce.current = null;
            setPreview(null);
            setLines({});
            form.reset();
            await reload();
          } catch (error) {
            if (error.status === 409) setPreview(null);
            throw error;
          }
        });
      } finally {
        locked.current = false;
        setBusy(false);
      }
    }}>
      <fieldset disabled={busy} className="checkout-fields">
        <label>Correo del cliente, opcional<input name="email" type="email" /></label>
        <label>Medio de pago<select name="payment"><option>Efectivo</option><option>Transferencia</option><option>Mercado Pago</option></select></label>
      </fieldset>
      {preview && <div aria-live="polite">
        {preview.lines.map(line => <p key={line.id}>{line.qty} × {line.name} · {money(line.total)}</p>)}
        <p><strong>Total {money(preview.total)}</strong> · {preview.points} puntos</p>
      </div>}
      <button className="primary" disabled={busy || !Object.keys(lines).length}>
        {busy ? 'Verificando…' : preview ? 'Registrar venta pagada' : 'Calcular total'}
      </button>
    </form>
  </section>;
}
