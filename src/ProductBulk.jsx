import React, { useState } from 'react';
import { money } from '../netlify/functions/domain.js';

export function ProductBulk({ api, run, reload, products }) {
  const [mode, setMode] = useState('price');
  const [preview, setPreview] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const categories = [...new Set(products.map(product => product.category).filter(Boolean))].sort();
  const perform = async operation => {
    setBusy(true);
    try { await run(operation); }
    finally { setBusy(false); }
  };
  return <details>
    <summary>Edición masiva por categoría</summary>
    <form className="panel" onChange={() => { setPreview(null); setNotice(''); }} onSubmit={event => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.currentTarget));
      const amount = Number(data.amount) * (mode === 'price' ? 100 : 1);
      const payload = { category: data.category, mode, amount: Math.round(amount) };
      void perform(async () => setPreview({ payload, ...await api('bulk-preview', payload) }));
    }}>
      <label>Categoría<select required name="category">
        <option value="">Elegí una categoría</option>{categories.map(category => <option key={category}>{category}</option>)}
      </select></label>
      <label>Campo<select value={mode} onChange={event => setMode(event.target.value)}>
        <option value="price">Precio</option><option value="stock">Stock</option>
      </select></label>
      <label>{mode === 'price' ? 'Variación porcentual' : 'Unidades a sumar o restar'}
        <input name="amount" type="number" step={mode === 'price' ? '0.01' : '1'} required />
      </label>
      <button disabled={busy}>Ver cambios</button>
    </form>
    {preview && <section className="panel">
      <h3>Vista previa de {preview.changes.length} productos</h3>
      <ul>{preview.changes.map(change => <li key={change.id}>
        {change.name} · {mode === 'price' ? money(change.beforePrice) + ' → ' + money(change.price)
          : change.beforeStock + ' → ' + change.stock + ' unidades'}
      </li>)}</ul>
      <button className="primary" disabled={busy} onClick={() => perform(async () => {
        await api('bulk-apply', { ...preview.payload, previewId: preview.previewId });
        setPreview(null);
        setNotice('Cambios guardados.');
        await reload();
      })}>Confirmar cambios</button>
    </section>}
    {notice && <p role="status">{notice}</p>}
  </details>;
}
