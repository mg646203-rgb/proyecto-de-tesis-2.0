import { useCallback, useEffect, useState } from 'react';
import { Lock, Trash2 } from 'lucide-react';
import { canchaApi, formatFecha, gestionApi, todayIso } from '../../services/api';
import ui from '../../pages/ui.module.css';

// Cierre de horarios: el dueño bloquea bloques por mantención, lluvia o eventos.
export function CierreHorarios() {
  const [cancha, setCancha] = useState(null);
  const [lista, setLista] = useState([]);
  const [form, setForm] = useState({ fecha: todayIso(1), horaInicio: '', horaFin: '', motivo: '' });
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const cargar = useCallback(async () => {
    try {
      setLista(await gestionApi.bloqueos());
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    cargar();
    canchaApi.get().then(setCancha).catch((e) => setError(e.message));
  }, [cargar]);

  // Horas de bloque según el horario de atención del recinto.
  const horas = [];
  if (cancha) {
    const toMin = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
    const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    for (let m = toMin(cancha.horaApertura); m <= toMin(cancha.horaCierre); m += cancha.duracionBloqueMin) horas.push(fmt(m));
  }
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const guardar = async (e) => {
    e.preventDefault();
    setError('');
    setAviso('');
    try {
      const b = await gestionApi.crearBloqueo(form);
      setAviso(`Horario cerrado: ${formatFecha(b.fecha)} de ${b.horaInicio} a ${b.horaFin}. Los jugadores ya no pueden reservarlo.`);
      setForm((f) => ({ ...f, motivo: '' }));
      cargar();
    } catch (err) {
      setError(err.message);
    }
  };

  const eliminar = async (b) => {
    setError('');
    setAviso('');
    try {
      await gestionApi.eliminarBloqueo(b.id);
      setAviso(`Se reabrió ${formatFecha(b.fecha)} de ${b.horaInicio} a ${b.horaFin}.`);
      cargar();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className={ui.grid2}>
      <section className={ui.card}>
        <h2 className={ui.cardTitle}>Cerrar un horario</h2>
        <p className={ui.cardSub}>Para mantención, lluvia o eventos. Los bloques cerrados aparecen como "Cerrado" y nadie puede reservarlos.</p>
        {error && <div className={ui.alertError}>{error}</div>}
        {aviso && <div className={ui.alertOk}>{aviso}</div>}
        <form onSubmit={guardar}>
          <div className={ui.formGrid}>
            <div>
              <label className={ui.label} htmlFor="b-fecha">Fecha</label>
              <input id="b-fecha" type="date" className={ui.input} min={todayIso()} value={form.fecha} onChange={set('fecha')} required />
            </div>
            <div>
              <label className={ui.label} htmlFor="b-motivo">Motivo</label>
              <input id="b-motivo" className={ui.input} maxLength={80} placeholder="Ej: mantención del pasto" value={form.motivo} onChange={set('motivo')} required />
            </div>
            <div>
              <label className={ui.label} htmlFor="b-ini">Desde</label>
              <select id="b-ini" className={ui.input} value={form.horaInicio} onChange={set('horaInicio')} required>
                <option value="">Elegir…</option>
                {horas.slice(0, -1).map((h) => <option key={h} value={h}>{h}</option>)}
              </select>
            </div>
            <div>
              <label className={ui.label} htmlFor="b-fin">Hasta</label>
              <select id="b-fin" className={ui.input} value={form.horaFin} onChange={set('horaFin')} required>
                <option value="">Elegir…</option>
                {horas.slice(1).filter((h) => !form.horaInicio || h > form.horaInicio).map((h) => <option key={h} value={h}>{h}</option>)}
              </select>
            </div>
          </div>
          <button type="submit" className={ui.btnPrimary}><Lock size={15} /> Cerrar horario</button>
        </form>
      </section>

      <section className={ui.card}>
        <h2 className={ui.cardTitle}>Horarios cerrados próximos</h2>
        {lista.length === 0 ? (
          <p className={ui.cardSub}>No hay horarios cerrados.</p>
        ) : (
          <table className={ui.table}>
            <thead><tr><th>Fecha</th><th>Horario</th><th>Motivo</th><th /></tr></thead>
            <tbody>
              {lista.map((b) => (
                <tr key={b.id}>
                  <td>{formatFecha(b.fecha)}</td>
                  <td className={ui.mono}>{b.horaInicio}–{b.horaFin}</td>
                  <td>{b.motivo}</td>
                  <td><button type="button" className={ui.btnGhost} onClick={() => eliminar(b)} title="Reabrir"><Trash2 size={14} /> Reabrir</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
