import React, { useRef, useState } from 'react';
import { money } from '../netlify/functions/domain.js';

export function Checkout({ api, items, slots, profile, user, onPlaced, onBusyChange, run }) {
  const [preview, setPreview] = useState(null);
  const [useSaved, setUseSaved] = useState(!!profile?.address);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);

  const submit = async event => {
    event.preventDefault();
    if (submitting.current) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    if (useSaved && profile?.address) data.address = profile.address;
    const payload = { ...data, lines: items.map(({ id, qty }) => ({ id, qty })) };
    if (!onBusyChange(true)) return;
    submitting.current = true;
    setBusy(true);
    try {
      await run(async () => {
        if (!preview) {
          setPreview(await api('quote', payload));
          return;
        }
        const nonce = localStorage.getItem('spa-nonce') || crypto.randomUUID();
        localStorage.setItem('spa-nonce', nonce);
        try {
          const order = await api('order', { ...payload, nonce, quoteId: preview.quoteId });
          onPlaced(order);
        } catch (error) {
          if ([400, 409].includes(error.status)) setPreview(null);
          throw error;
        }
      });
    } finally {
      submitting.current = false;
      onBusyChange(false);
      setBusy(false);
    }
  };

  return <form onSubmit={submit} className="panel" onChange={() => setPreview(null)}>
    <h2>Datos de entrega</h2>
    <fieldset disabled={busy} className="checkout-fields">
      <label>Nombre y apellido<input name="name" autoComplete="name" defaultValue={profile?.name || user?.displayName || ''} required /></label>
      <label>Teléfono<input name="phone" type="tel" autoComplete="tel" defaultValue={profile?.phone || ''} required /></label>
      {profile?.address && <label>Dirección de entrega
        <select value={useSaved ? 'saved' : 'new'} onChange={event => setUseSaved(event.target.value === 'saved')}>
          <option value="saved">{profile.address}</option><option value="new">Usar otra dirección</option>
        </select>
      </label>}
      {(!useSaved || !profile?.address) && <label>Dirección completa<input name="address" autoComplete="street-address" required /></label>}
      <label>Horario<select name="slot" required>
        <option value="">Elegí una franja horaria</option>
        {slots.map(slot => <option key={slot.id} value={slot.id}>{slot.label}</option>)}
      </select></label>
      <label>Medio de pago preferido<select name="payment"><option>Efectivo</option><option>Transferencia</option><option>Mercado Pago</option></select></label>
      <label>Observaciones<textarea name="notes" maxLength={500} /></label>
    </fieldset>
    {preview && <section aria-live="polite" className="checkout-quote">
      <h3>Importe del pedido</h3>
      <ul>{preview.lines.map(line => <li key={line.id}>{line.qty} × {line.name} · {money(line.total)}</li>)}</ul>
      <p>Productos {money(preview.subtotal)} · Envío {money(preview.shipping)}</p>
      <p><strong>Total {money(preview.total)}</strong></p>
      {user && <p>Puntos Spa estimados: {preview.points}</p>}
    </section>}
    <button className="primary" disabled={busy || !slots.length || items.some(line => !line.p)}>
      {busy ? 'Verificando…' : preview ? 'Registrar pedido para enviar por WhatsApp' : 'Revisar importe y entrega'}
    </button>
  </form>;
}
