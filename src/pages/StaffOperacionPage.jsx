import { useCallback, useEffect, useState } from 'react';
import { DoorClosed, DoorOpen, Lightbulb, LightbulbOff, RefreshCw } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { useLiveStream } from '../hooks/useLiveStream';
import { ESTADO_RESERVA, formatClp, formatHora, iotApi, reservasApi, todayIso } from '../services/api';
import ui from './ui.module.css';

const MOTIVO_TXT = {
  ingreso: 'Ingreso',
  reingreso: 'Reingreso',
  qr_invalido: 'QR inválido',
  no_existe: 'Reserva inexistente',
  no_pagada: 'No pagada',
  cancelada: 'Cancelada',
  anticipado: 'Antes de horario',
  vencido: 'Fuera de horario',
  otra_fecha: 'Otro día',
  no_en_lista: 'No figura en la lista sin conexión',
  offline_inconsistente: 'Revisar: QR no válido',
};

// Textos simples para el registro (sin términos técnicos).
const ACCION_TXT = {
  'puerta:abrir': 'Puerta abierta',
  'puerta:cerrar': 'Puerta cerrada',
  'luces:encender': 'Luces encendidas',
  'luces:apagar': 'Luces apagadas',
};
const ORIGEN_TXT = { validacion_qr: 'al validar QR', fin_reserva: 'fin del turno', manual: 'control manual' };
const tipoDeTopico = (topico = '') => (topico.endsWith('/puerta') ? 'puerta' : 'luces');
const MANUAL_TXT = { abrir: 'Abrir puerta', cerrar: 'Cerrar puerta', luces_on: 'Encender luces', luces_off: 'Apagar luces' };

// Operación diaria del recinto: estado de los dispositivos, control manual de
// respaldo, reservas del día y registro de eventos en vivo.
export function StaffOperacionPage() {
  const [mqtt, setMqtt] = useState(null);
  const [dispositivos, setDispositivos] = useState({});
  const [reservas, setReservas] = useState([]);
  const [log, setLog] = useState([]);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState('');

  const addLog = (text) => setLog((l) => [{ t: new Date().toISOString(), text }, ...l].slice(0, 80));

  const cargar = useCallback(async () => {
    try {
      const [d, r, ev] = await Promise.all([iotApi.dispositivos(), reservasApi.porFecha(todayIso()), iotApi.eventos(25)]);
      setMqtt(d.mqtt);
      setDispositivos(Object.fromEntries(d.dispositivos.map((x) => [x.codigo, x])));
      setReservas(r);
      // Historial inicial desde la base de datos
      const hist = [
        ...ev.accesos.map((a) => ({ t: a.fecha_hora, text: `${a.resultado === 'autorizado' ? '✔ Entrada' : '✖ Rechazado'} · ${a.codigo || 'sin código'} · ${MOTIVO_TXT[a.motivo] || a.motivo}${a.origen === 'offline' ? ' · sin conexión' : ''}` })),
        ...ev.comandos.map((c) => ({ t: c.enviado_en, text: `${ACCION_TXT[`${tipoDeTopico(c.topico)}:${c.accion}`] || c.accion} (${ORIGEN_TXT[c.origen] || c.origen}) · ${c.ack_dispositivo ? '✔ realizado' : '⚠ sin respuesta del equipo'}` })),
      ].sort((a, b) => new Date(b.t) - new Date(a.t));
      setLog(hist.slice(0, 80));
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  useLiveStream({
    poll: () => cargar(),
    dispositivo: (d) => setDispositivos((prev) => ({ ...prev, [d.codigo]: d })),
    acceso: (a) => {
      if (a.sincronizacion) {
        addLog(`SINCRONIZACIÓN: ${a.registrados} lecturas hechas sin conexión llegaron al servidor`);
        cargar();
        return;
      }
      addLog(`${a.autorizado ? '✔ Entrada' : '✖ Rechazado'} · ${a.codigo || 'sin código'} · ${MOTIVO_TXT[a.motivo] || a.motivo}`);
      reservasApi.porFecha(todayIso()).then(setReservas).catch(() => {});
    },
    comando: (c) => addLog(`${ACCION_TXT[`${c.tipo || (['encender', 'apagar'].includes(c.accion) ? 'luces' : 'puerta')}:${c.accion}`] || c.accion} · ✔ realizado`),
    reserva: () => reservasApi.porFecha(todayIso()).then(setReservas).catch(() => {}),
  });

  const comando = async (accion) => {
    setEnviando(accion);
    setError('');
    try {
      const r = await iotApi.comando(accion);
      if (!r.ok) setError(`La orden se publicó pero ningún dispositivo la confirmó (${r.error}).`);
      addLog(`${MANUAL_TXT[accion] || accion} (control manual) · ${r.ok ? '✔ realizado' : '⚠ el equipo no respondió'}`);
    } catch (e) {
      setError(e.message);
    } finally {
      setEnviando('');
    }
  };

  const lista = Object.values(dispositivos);

  return (
    <AppShell title="Operación del recinto" subtitle="Estado de los dispositivos, control manual de respaldo y reservas de hoy.">
      {error && <div className={ui.alertError}>{error}</div>}
      <div className={ui.grid2}>
        <div className={ui.stack}>
          <section className={ui.card}>
            <div className={ui.between}>
              <h2 className={ui.cardTitle}>Dispositivos</h2>
              <span className={`${ui.badge} ${mqtt?.connected ? ui.ok : ui.danger}`}>
                Sistema de control: {mqtt?.connected ? 'conectado' : 'sin conexión'}
              </span>
            </div>
            <p className={ui.cardSub}>Estado de la puerta y las luces, actualizado en vivo.</p>
            {lista.length === 0 && <div className={ui.empty}>Ningún equipo conectado todavía. Enciende el controlador de la cancha (o abre la maqueta 3D).</div>}
            <div className={ui.list}>
              {lista.map((d) => (
                <div key={d.codigo} className={`${ui.item} ${ui.device}`}>
                  <div>
                    <b>
                      <span className={`${ui.dot} ${d.enLinea ? ui.dotOn : ''}`} />
                      {d.codigo}
                    </b>
                    <div className={ui.cardSub} style={{ margin: 0 }}>
                      {d.tipo === 'GEMELO_DIGITAL' ? 'Maqueta digital 3D' : 'Controlador de la cancha'} · {d.enLinea ? 'en línea' : 'desconectado'}
                    </div>
                  </div>
                  <div className={ui.row}>
                    <span className={`${ui.badge} ${d.estado?.puerta === 'abierta' ? ui.warning : ui.muted}`}>Puerta {d.estado?.puerta || '?'}</span>
                    <span className={`${ui.badge} ${d.estado?.luces === 'on' ? ui.ok : ui.muted}`}>Luces {d.estado?.luces === 'on' ? 'encendidas' : 'apagadas'}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className={ui.card}>
            <h2 className={ui.cardTitle}>Control manual (respaldo)</h2>
            <p className={ui.cardSub}>Para casos excepcionales: cliente sin QR, falla del lector o mantención. Cada orden queda registrada con el usuario.</p>
            <div className={ui.row}>
              <button type="button" className={ui.btn} disabled={!!enviando} onClick={() => comando('abrir')}><DoorOpen size={15} /> Abrir puerta</button>
              <button type="button" className={ui.btn} disabled={!!enviando} onClick={() => comando('cerrar')}><DoorClosed size={15} /> Cerrar puerta</button>
              <button type="button" className={ui.btn} disabled={!!enviando} onClick={() => comando('luces_on')}><Lightbulb size={15} /> Encender luces</button>
              <button type="button" className={ui.btn} disabled={!!enviando} onClick={() => comando('luces_off')}><LightbulbOff size={15} /> Apagar luces</button>
            </div>
          </section>

          <section className={ui.card}>
            <div className={ui.between}>
              <h2 className={ui.cardTitle}>Reservas de hoy</h2>
              <button type="button" className={ui.btnGhost} onClick={cargar}><RefreshCw size={14} /></button>
            </div>
            {reservas.length === 0 ? (
              <p className={ui.cardSub}>No hay reservas para hoy.</p>
            ) : (
              <table className={ui.table}>
                <thead><tr><th>Hora</th><th>Código</th><th>Jugador</th><th>Monto</th><th>Estado</th></tr></thead>
                <tbody>
                  {reservas.map((r) => (
                    <tr key={r.codigo}>
                      <td className={ui.mono}>{r.horaInicio}–{r.horaFin}</td>
                      <td className={ui.mono}>{r.codigo}</td>
                      <td>{r.usuario?.nombre}</td>
                      <td>{formatClp(r.precio)}</td>
                      <td><span className={`${ui.badge} ${ui[ESTADO_RESERVA[r.estado].tone]}`}>{ESTADO_RESERVA[r.estado].label}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>

        <section className={ui.card}>
          <h2 className={ui.cardTitle}>Registro de eventos</h2>
          <p className={ui.cardSub}>Entradas validadas y acciones de puerta y luces del día.</p>
          <div className={ui.log} style={{ maxHeight: 640 }}>
            {log.map((l, i) => (
              <div key={i}>{formatHora(l.t)} · {l.text}</div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
