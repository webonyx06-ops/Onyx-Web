import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Admin } from './Admin.jsx';
import './style.css';
import './admin.css';

document.title = 'Panel de Administración · El Spa de tu Hogar';
const robots = document.createElement('meta');
robots.name = 'robots';
robots.content = 'noindex, nofollow, noarchive';
document.head.append(robots);

async function request(path, body) {
  const response = await fetch('/api/admi/' + path, {
    mode: 'same-origin',
    referrerPolicy: 'same-origin',
    method: body ? 'POST' : 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  const result = await response.json().catch(() => null);
  if (!result || !response.ok) throw Object.assign(new Error(result?.error || 'No se pudo conectar con el panel.'), { status: response.status });
  return result;
}

function Shell({ children, error, notice }) {
  return <main className="access-screen">
    <section className="access-layout">
      <div className="access-brand">
        <img src="/logo.jpeg" alt="El Spa de tu Hogar" />
      </div>
      <div className="access-content">
        <h1>Panel de Administración</h1>
        {error && <p role="alert" className="error">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {children}
      </div>
    </section>
  </main>;
}

function Login({ submit, busy }) {
  const [visible, setVisible] = useState(false);
  return <form className="access-form" onSubmit={submit}>
    <label>Usuario<input name="username" autoComplete="username" maxLength={32} autoCapitalize="none" required /></label>
    <label htmlFor="spa-admin-password">Contraseña</label>
    <div className="password-row">
      <input id="spa-admin-password" name="password" type={visible ? 'text' : 'password'} autoComplete="current-password" required maxLength={128} />
      <button type="button" aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? 'Ocultar' : 'Mostrar'}</button>
    </div>
    <details><summary>Usar un código de autenticación</summary>
      <label>Código de seis dígitos<input name="otp" autoComplete="one-time-code" inputMode="numeric" maxLength={6} /></label>
    </details>
    <button className="primary" disabled={busy}>{busy ? 'Ingresando…' : 'Iniciar sesión'}</button>
  </form>;
}

function PasswordForm({ submit, busy, forced }) {
  return <form className="access-form" onSubmit={submit}>
    {forced && <p>Cambiá la contraseña inicial para abrir el panel.</p>}
    <label>Contraseña actual<input type="password" name="currentPassword" required autoComplete="current-password" /></label>
    <label>Contraseña nueva<input type="password" name="newPassword" required minLength={14} maxLength={128} autoComplete="new-password" /></label>
    <label>Repetí la contraseña nueva<input type="password" name="confirmation" required minLength={14} maxLength={128} autoComplete="new-password" /></label>
    <button className="primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar contraseña'}</button>
  </form>;
}

function AdminApp() {
  const [session, setSession] = useState(undefined);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [security, setSecurity] = useState(false);
  const [secret, setSecret] = useState('');
  const [logs, setLogs] = useState(null);
  const [actions, setActions] = useState(null);
  const locked = useRef(false);

  const reset = () => {
    setSession(null);
    setData(null);
    setSecurity(false);
    setSecret('');
    setLogs(null);
    setActions(null);
  };
  const api = async (path, body) => {
    try { return await request(path, body); }
    catch (failure) {
      if (failure.status === 401) reset();
      throw failure;
    }
  };
  const loadDashboard = async () => setData(await api('admin'));
  const run = async work => {
    setError('');
    try { await work(); }
    catch (failure) { setError(failure.message); }
  };
  const submit = onSubmit => async event => {
    event.preventDefault();
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setNotice('');
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    try { await run(() => onSubmit(fields)); }
    finally {
      locked.current = false;
      setBusy(false);
    }
  };
  const loadSession = async () => {
    let current;
    try { current = await request('session'); }
    catch (failure) {
      reset();
      if (failure.status !== 401) throw failure;
      return;
    }
    setSession(current);
    if (!current.mustChangePassword) await loadDashboard();
  };
  useEffect(() => { void run(loadSession); }, []);
  useEffect(() => {
    if (!session) return;
    const timer = setInterval(() => {
      request('session').catch(failure => {
        if (failure.status === 401) {
          reset();
          setError('La sesión terminó. Volvé a ingresar.');
        }
      });
    }, 30_000);
    return () => clearInterval(timer);
  }, [session]);

  const signIn = submit(async fields => {
    await request('login', fields);
    await loadSession();
  });
  const changePassword = submit(async fields => {
    if (fields.newPassword !== fields.confirmation) throw new Error('Las contraseñas nuevas no coinciden.');
    await api('password', { currentPassword: fields.currentPassword, newPassword: fields.newPassword });
    reset();
    setNotice('Contraseña actualizada. Ingresá con la nueva.');
  });
  const signOut = () => run(async () => {
    await request('logout', {});
    reset();
    setNotice('');
  });

  if (session === undefined) return <Shell><p role="status">Verificando sesión…</p></Shell>;
  if (!session) return <Shell error={error} notice={notice}><Login submit={signIn} busy={busy} /></Shell>;
  if (session.mustChangePassword) return <Shell error={error}>
    <PasswordForm submit={changePassword} busy={busy} forced />
    <button type="button" onClick={signOut}>Cerrar sesión</button>
  </Shell>;

  return <div className="admin-site">
    <header className="admin-top">
      <strong>Panel de Administración</strong>
      <div className="admin-actions">
        <button type="button" onClick={() => { setSecurity(!security); setSecret(''); setLogs(null); setActions(null); }}>
          {security ? 'Volver al dashboard' : 'Seguridad'}
        </button>
        <button type="button" onClick={signOut}>Cerrar sesión</button>
      </div>
    </header>
    <main>
      {error && <p className="error" role="alert">{error}</p>}
      {security ? <>
        <h1>Seguridad</h1>
        <section className="panel">
          <h2>Cambiar contraseña</h2>
          <PasswordForm submit={changePassword} busy={busy} />
        </section>
        {session.totpAvailable && <section className="panel">
          <h2>Verificación en dos pasos</h2>
          {session.totpActive ? <p>Activa.</p> : !secret ?
            <button type="button" onClick={() => run(async () => setSecret((await api('totp-start', {})).secret))}>Configurar</button> :
            <form className="access-form" onSubmit={submit(async fields => {
              await api('totp-confirm', fields);
              reset();
              setNotice('Verificación activada. Al ingresar, usá un código nuevo de tu aplicación.');
            })}>
              <p>Agregá esta clave en tu aplicación de autenticación como una cuenta basada en tiempo.</p>
              <code className="totp-secret">{secret}</code>
              <label>Código de seis dígitos<input name="otp" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" required /></label>
              <button className="primary" disabled={busy}>Activar verificación</button>
            </form>}
        </section>}
        {session.role === 'superadmin' && <section className="panel">
          <h2>Historial de accesos</h2>
          <button onClick={() => run(async () => setLogs((await api('access-history')).logs))}>Ver últimos accesos</button>
          {logs?.map(log => <p key={log.id}>
            {new Date(log.at).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })}{' · '}
            {log.user || 'Usuario desconocido'}{' · '}
            {({ login: 'Ingreso', logout: 'Cierre de sesión', password: 'Cambio de contraseña', 'totp-enabled': 'Verificación activada' })[log.action] || log.action}{' · '}
            {({ success: 'Correcto', failure: 'Fallido', started: 'Iniciado' })[log.outcome] || log.outcome}
          </p>)}
        </section>}
        {session.role === 'superadmin' && <section className="panel">
          <h2>Historial de acciones</h2>
          <button onClick={() => run(async () => setActions((await api('action-history')).logs))}>Ver últimas acciones</button>
          {actions?.length === 0 && <p>Todavía no hay acciones registradas.</p>}
          {actions?.map(log => <p key={log.id}>
            {new Date(log.at).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })}{' · '}
            {({ product: 'Producto', status: 'Estado de pedido', 'stock-order': 'Movimiento de stock', slot: 'Franja de entrega', settings: 'Configuración', price: 'Precio' })[log.action] || log.action}
            {' · '}{log.target}{' · '}{log.actor}
          </p>)}
        </section>}
      </> : data
        ? <Admin data={data} reload={loadDashboard} run={run} superadmin={session.role === 'superadmin'} api={api} />
        : <button onClick={() => run(loadDashboard)}>Cargar dashboard</button>}
    </main>
  </div>;
}

createRoot(document.getElementById('root')).render(<AdminApp />);
