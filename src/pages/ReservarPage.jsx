import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Clock,
  CreditCard,
  FileText,
  Lock,
  MapPin,
  QrCode,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { useReservas } from '../context/ReservasContext';
import { TIME_SLOTS, formatClp, getTodayIsoDate, pricingApi } from '../services/api';
import styles from './ReservarPage.module.css';

function buildDateStrip(daysCount = 14) {
  const days = [];
  const base = new Date();
  for (let i = 0; i < daysCount; i += 1) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const iso = `${y}-${m}-${day}`;
    const weekday = d
      .toLocaleDateString('es-CL', { weekday: 'short' })
      .replace('.', '')
      .toUpperCase();
    const month = d
      .toLocaleDateString('es-CL', { month: 'short' })
      .replace('.', '')
      .toUpperCase();
    days.push({
      iso,
      weekday: i === 0 ? 'HOY' : weekday,
      dayNumber: day,
      month,
    });
  }
  return days;
}

function formatReadableDate(isoDate) {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('es-CL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

function formatSeconds(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function ReservarPage() {
  const {
    venues,
    priceRulesMap,
    preselectedTarget,
    userBookings,
    getOccupiedSlotsFor,
    holdSlotForCheckout,
    releaseSlotHold,
    confirmPaymentBooking,
    cancelReservation,
    selectActiveBooking,
  } = useReservas();
  const navigate = useNavigate();

  const dateStrip = useMemo(() => buildDateStrip(14), []);
  const todayIso = useMemo(() => getTodayIsoDate(), []);

  const [selectedVenueId, setSelectedVenueId] = useState(
    () => preselectedTarget?.venueId || venues[0]?.id || ''
  );
  const [selectedCourtId, setSelectedCourtId] = useState(
    () => preselectedTarget?.courtId || venues[0]?.courts[0]?.id || ''
  );
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [selectedSlotId, setSelectedSlotId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // BPMN Proceso 1: Bloqueo temporal de 15 minutos + Pasarela de pago
  const [activeHold, setActiveHold] = useState(null);
  const [holdSecondsLeft, setHoldSecondsLeft] = useState(0);
  const [selectedGateway, setSelectedGateway] = useState('Webpay Plus');
  const [receiptModal, setReceiptModal] = useState(null);

  useEffect(() => {
    if (preselectedTarget?.venueId) {
      setSelectedVenueId(preselectedTarget.venueId);
      const targetVenue = venues.find((v) => v.id === preselectedTarget.venueId);
      if (targetVenue) {
        const validCourt = targetVenue.courts.find((c) => c.id === preselectedTarget.courtId);
        setSelectedCourtId(validCourt ? validCourt.id : targetVenue.courts[0]?.id || '');
      }
    }
  }, [preselectedTarget, venues]);

  useEffect(() => {
    if (!activeHold) return undefined;
    const updateRemaining = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(activeHold.expiresAt).getTime() - Date.now()) / 1000)
      );
      setHoldSecondsLeft(diff);
      if (diff <= 0) {
        releaseSlotHold(activeHold.id);
        setActiveHold(null);
        setErrorMsg('El bloqueo temporal de 15 minutos expiró y la franja fue liberada.');
      }
    };
    updateRemaining();
    const timer = setInterval(updateRemaining, 1000);
    return () => clearInterval(timer);
  }, [activeHold, releaseSlotHold]);

  const selectedVenue = useMemo(
    () => venues.find((v) => v.id === selectedVenueId) || venues[0],
    [venues, selectedVenueId]
  );

  const selectedCourt = useMemo(() => {
    if (!selectedVenue) return null;
    return (
      selectedVenue.courts.find((c) => c.id === selectedCourtId) || selectedVenue.courts[0] || null
    );
  }, [selectedVenue, selectedCourtId]);

  const currentPriceRule = useMemo(() => {
    if (!selectedCourt) return null;
    return priceRulesMap[selectedCourt.id] || pricingApi.getRuleForCourt(selectedCourt);
  }, [selectedCourt, priceRulesMap]);

  const occupiedSlots = useMemo(() => {
    if (!selectedCourt) return [];
    return getOccupiedSlotsFor(selectedCourt.id, selectedDate);
  }, [selectedCourt, selectedDate, getOccupiedSlotsFor]);

  useEffect(() => {
    if (selectedSlotId && !activeHold && occupiedSlots.includes(selectedSlotId)) {
      setSelectedSlotId('');
    }
  }, [occupiedSlots, selectedSlotId, activeHold]);

  const selectedSlot = useMemo(
    () => TIME_SLOTS.find((s) => s.id === selectedSlotId) || null,
    [selectedSlotId]
  );

  const slotPricesMap = useMemo(() => {
    const map = {};
    if (!selectedCourt) return map;
    TIME_SLOTS.forEach((slot) => {
      map[slot.id] = pricingApi.calculateSlotPrice(selectedCourt, slot, selectedDate);
    });
    return map;
  }, [selectedCourt, selectedDate, currentPriceRule]);

  const selectedPricing = selectedSlot ? slotPricesMap[selectedSlot.id] : null;
  const availableCount = TIME_SLOTS.length - occupiedSlots.length;

  const previewCode = useMemo(() => {
    if (!selectedDate || !selectedSlot) return 'PENDIENTE';
    return `CS-${selectedDate.replaceAll('-', '').slice(2)}-${selectedSlot.start.replace(':', '')}`;
  }, [selectedDate, selectedSlot]);

  const handleVenueChange = (nextVenueId) => {
    if (activeHold) {
      releaseSlotHold(activeHold.id);
      setActiveHold(null);
    }
    setSelectedVenueId(nextVenueId);
    const nextVenue = venues.find((v) => v.id === nextVenueId);
    setSelectedCourtId(nextVenue?.courts[0]?.id || '');
    setSelectedSlotId('');
    setErrorMsg('');
    setStatusMsg('');
  };

  const handleInitiateHold = (event) => {
    event.preventDefault();
    setErrorMsg('');
    setStatusMsg('');

    if (!selectedVenue || !selectedCourt || !selectedSlot) {
      setErrorMsg('Elige un complejo, cancha y bloque horario disponible.');
      return;
    }

    try {
      const hold = holdSlotForCheckout({
        venueId: selectedVenue.id,
        courtId: selectedCourt.id,
        date: selectedDate,
        slot: selectedSlot,
      });
      setActiveHold(hold);
      setStatusMsg('Horario bloqueado por 15 minutos mientras completas el pago.');
    } catch (err) {
      setErrorMsg(err.message || 'No fue posible bloquear la franja horaria.');
    }
  };

  const handleGatewayOutcome = (outcome) => {
    if (!activeHold || !selectedVenue || !selectedCourt || !selectedSlot) return;
    setErrorMsg('');
    setStatusMsg('');

    try {
      const { booking, payment } = confirmPaymentBooking({
        hold: activeHold,
        venueId: selectedVenue.id,
        courtId: selectedCourt.id,
        date: selectedDate,
        slot: selectedSlot,
        gateway: selectedGateway,
        outcome,
      });
      setActiveHold(null);
      setSelectedSlotId('');
      setReceiptModal({ booking, payment });
    } catch (err) {
      setActiveHold(null);
      setSelectedSlotId('');
      setErrorMsg(err.message || 'El pago fue rechazado por la pasarela.');
    }
  };

  const handleCancelHold = () => {
    if (!activeHold) return;
    releaseSlotHold(activeHold.id);
    setActiveHold(null);
    setStatusMsg('Bloqueo temporal liberado.');
  };

  const handleCancelBooking = (bookingId) => {
    setErrorMsg('');
    setStatusMsg('');
    try {
      const cancelled = cancelReservation(bookingId);
      setStatusMsg(
        `Reserva ${cancelled.bookingCode} cancelada. El horario ${cancelled.slotLabel} quedó liberado.`
      );
    } catch (err) {
      setErrorMsg(err.message || 'No se pudo cancelar la reserva.');
    }
  };

  const handleOpenBookingQr = (bookingId) => {
    selectActiveBooking(bookingId);
    navigate('/mi-acceso-qr');
  };

  return (
    <AppShell
      title="Reservar Turno"
      subtitle="Tarificación dinámica por franja horaria (valle / pico), bloqueo temporal de 15 min, pago en pasarela con comprobante y emisión de pase QR."
    >
      <div className={styles.layout}>
        <div className={styles.leftCol}>
          {/* 1. Recinto y cancha */}
          <section className={styles.panel}>
            <div className={styles.panelTop}>
              <span className={styles.stepLabel}>01 / COMPLEJO Y CANCHA</span>
              {selectedVenue && (
                <span className={styles.monoMeta}>
                  {selectedVenue.comuna} · {selectedVenue.phone}
                </span>
              )}
            </div>

            <div className={styles.selectorsGrid}>
              <div className={styles.field}>
                <label htmlFor="booking-venue">Recinto</label>
                <select
                  id="booking-venue"
                  value={selectedVenue?.id || ''}
                  onChange={(e) => handleVenueChange(e.target.value)}
                >
                  {venues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.comuna})
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.field}>
                <label htmlFor="booking-court">Cancha</label>
                <select
                  id="booking-court"
                  value={selectedCourt?.id || ''}
                  onChange={(e) => {
                    if (activeHold) {
                      releaseSlotHold(activeHold.id);
                      setActiveHold(null);
                    }
                    setSelectedCourtId(e.target.value);
                    setSelectedSlotId('');
                    setErrorMsg('');
                  }}
                >
                  {(selectedVenue?.courts || []).map((c) => {
                    const r = priceRulesMap[c.id] || pricingApi.getRuleForCourt(c);
                    return (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.roofType} · Valle {formatClp(r.precioBaseValle)} / Pico{' '}
                        {formatClp(r.precioBasePico)}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {selectedVenue && selectedCourt && (
              <div className={styles.venueBar}>
                <MapPin size={14} />
                <span>
                  {selectedVenue.address} — {selectedCourt.name} · {selectedCourt.roofType} ·{' '}
                  {selectedCourt.surface} · Cancelación sin costo hasta{' '}
                  {currentPriceRule?.cancelacionSinCostoHoras || 12}h antes
                </span>
              </div>
            )}
          </section>

          {/* 2. Calendario horizontal compacto */}
          <section className={styles.panel}>
            <div className={styles.panelTop}>
              <span className={styles.stepLabel}>02 / FECHA</span>
              <span className={styles.monoMeta}>{formatReadableDate(selectedDate)}</span>
            </div>

            <div className={styles.dateStrip} role="radiogroup" aria-label="Seleccionar fecha">
              {dateStrip.map((d) => {
                const isSelected = d.iso === selectedDate;
                return (
                  <button
                    key={d.iso}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    className={`${styles.dateCell} ${isSelected ? styles.dateCellActive : ''}`}
                    onClick={() => {
                      if (activeHold) {
                        releaseSlotHold(activeHold.id);
                        setActiveHold(null);
                      }
                      setSelectedDate(d.iso);
                      setSelectedSlotId('');
                      setErrorMsg('');
                    }}
                  >
                    <span className={styles.dateWeekday}>{d.weekday}</span>
                    <strong className={styles.dateDay}>{d.dayNumber}</strong>
                    <span className={styles.dateMonth}>{d.month}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Matriz de bloques horarios con tarificación dinámica */}
          <section className={styles.panel}>
            <div className={styles.slotsHeader}>
              <div>
                <span className={styles.stepLabel}>
                  03 / FRANJAS HORARIAS (08:00 – 23:00 · TARIFICACIÓN DINÁMICA)
                </span>
                <p className={styles.slotsSub}>
                  {availableCount} de {TIME_SLOTS.length} bloques disponibles en{' '}
                  <strong>{selectedCourt?.name}</strong> (Valle 08–18h · Pico 18–23h)
                </p>
              </div>

              <div className={styles.legend}>
                <span className={styles.legendItem}>
                  <span className={`${styles.legendSwatch} ${styles.swatchFree}`} />
                  Disponible
                </span>
                <span className={styles.legendItem}>
                  <span className={`${styles.legendSwatch} ${styles.swatchBusy}`} />
                  Reservado
                </span>
                <span className={styles.legendItem}>
                  <span className={`${styles.legendSwatch} ${styles.swatchActive}`} />
                  Seleccionado
                </span>
              </div>
            </div>

            <div className={styles.slotsMatrix} role="radiogroup" aria-label="Horarios">
              {TIME_SLOTS.map((slot) => {
                const isOccupied = occupiedSlots.includes(slot.id);
                const isSelected = selectedSlotId === slot.id;
                const pricing = slotPricesMap[slot.id];

                return (
                  <button
                    key={slot.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    disabled={isOccupied || Boolean(activeHold)}
                    onClick={() => {
                      setSelectedSlotId(slot.id);
                      setErrorMsg('');
                      setStatusMsg('');
                    }}
                    className={`${styles.slotBtn} ${
                      isOccupied
                        ? styles.slotBusy
                        : isSelected
                          ? styles.slotSelected
                          : styles.slotFree
                    }`}
                  >
                    <div className={styles.slotTopRow}>
                      <span className={styles.slotRange}>{slot.label}</span>
                      <span
                        className={`${styles.bandTag} ${
                          slot.bandType === 'pico' ? styles.bandPico : styles.bandValle
                        }`}
                      >
                        {slot.bandType === 'pico' ? 'PICO' : 'VALLE'}
                      </span>
                    </div>
                    <span className={styles.slotBadge}>
                      {isOccupied ? (
                        <>
                          <Lock size={11} />
                          <span>OCUPADO</span>
                        </>
                      ) : isSelected ? (
                        <>
                          <Check size={12} strokeWidth={2.8} />
                          <span>{formatClp(pricing?.priceClp || 0)}</span>
                        </>
                      ) : (
                        <span>
                          {formatClp(pricing?.priceClp || 0)}
                          {pricing?.isDiscounted ? ' · REBAJA' : ''}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Panel lateral fijo de resumen y pasarela */}
        <aside className={styles.rightCol}>
          <form className={styles.summaryCard} onSubmit={handleInitiateHold}>
            <div className={styles.summaryHeader}>
              <span className={styles.stepLabel}>RESUMEN Y PAGO</span>
              <span className={styles.codeChip}>{previewCode}</span>
            </div>

            {errorMsg && (
              <div className={styles.errorAlert} role="alert">
                <AlertCircle size={15} />
                <span>{errorMsg}</span>
              </div>
            )}

            {statusMsg && (
              <div className={styles.infoAlert} role="status">
                <ShieldCheck size={15} />
                <span>{statusMsg}</span>
              </div>
            )}

            <dl className={styles.summaryList}>
              <div className={styles.summaryRow}>
                <dt>Complejo</dt>
                <dd>{selectedVenue?.name || '—'}</dd>
              </div>
              <div className={styles.summaryRow}>
                <dt>Cancha</dt>
                <dd>{selectedCourt ? `${selectedCourt.name} · ${selectedCourt.roofType}` : '—'}</dd>
              </div>
              <div className={styles.summaryRow}>
                <dt>Fecha</dt>
                <dd className={styles.monoVal}>{selectedDate}</dd>
              </div>
              <div className={styles.summaryRow}>
                <dt>Franja</dt>
                <dd>
                  {selectedSlot ? (
                    <span className={styles.slotChip}>
                      {selectedSlot.label} ({selectedSlot.bandType.toUpperCase()})
                    </span>
                  ) : (
                    <span className={styles.muted}>Elige un bloque</span>
                  )}
                </dd>
              </div>
              {selectedPricing && (
                <div className={styles.summaryRow}>
                  <dt>Rango regulado</dt>
                  <dd className={styles.monoVal}>
                    {formatClp(selectedPricing.minClp)} – {formatClp(selectedPricing.maxClp)}
                  </dd>
                </div>
              )}
            </dl>

            <div className={styles.totalRow}>
              <div>
                <span className={styles.totalLabel}>Precio final informado (Ley 19.496)</span>
                <span className={styles.totalSub}>
                  {selectedSlot
                    ? `Franja ${selectedSlot.bandType} · 60 min · IVA incl.`
                    : 'Selecciona un bloque horario'}
                </span>
              </div>
              <strong className={styles.totalAmount}>
                {selectedPricing ? formatClp(selectedPricing.priceClp) : '—'}
              </strong>
            </div>

            {!activeHold ? (
              <button type="submit" className={styles.confirmBtn} disabled={!selectedSlot}>
                <CreditCard size={16} />
                <span>Bloquear 15 min e ir a pago</span>
                <ArrowRight size={15} />
              </button>
            ) : (
              <div className={styles.checkoutBox}>
                <div className={styles.holdTimerRow}>
                  <span className={styles.holdTimerLabel}>
                    <Clock size={14} />
                    <span>BLOQUEO TEMPORAL ACTIVO</span>
                  </span>
                  <strong className={styles.holdCountdown}>{formatSeconds(holdSecondsLeft)}</strong>
                </div>

                <div className={styles.field}>
                  <label htmlFor="payment-gateway">Pasarela de pago (Webhook HTTPS)</label>
                  <select
                    id="payment-gateway"
                    value={selectedGateway}
                    onChange={(e) => setSelectedGateway(e.target.value)}
                  >
                    <option value="Webpay Plus">Webpay Plus (Transbank)</option>
                    <option value="Mercado Pago">Mercado Pago Chile</option>
                  </select>
                </div>

                <div className={styles.gatewayActions}>
                  <button
                    type="button"
                    className={styles.confirmBtn}
                    onClick={() => handleGatewayOutcome('approved')}
                  >
                    <QrCode size={16} />
                    <span>Aprobar pago y emitir QR</span>
                  </button>
                  <div className={styles.gatewaySecondaryRow}>
                    <button
                      type="button"
                      className={styles.rejectBtn}
                      onClick={() => handleGatewayOutcome('rejected')}
                    >
                      <XCircle size={14} />
                      <span>Simular rechazo</span>
                    </button>
                    <button type="button" className={styles.releaseBtn} onClick={handleCancelHold}>
                      Liberar bloqueo
                    </button>
                  </div>
                </div>
              </div>
            )}
          </form>

          {userBookings.length > 0 && (
            <section className={styles.historyCard}>
              <div className={styles.historyHeader}>
                <span>MIS RESERVAS</span>
                <span>{userBookings.length}</span>
              </div>
              <ul className={styles.historyList}>
                {userBookings.slice(0, 6).map((item) => {
                  const isCancelled = item.status === 'cancelled';
                  return (
                    <li
                      key={item.id}
                      className={`${styles.historyItem} ${isCancelled ? styles.historyCancelled : ''}`}
                    >
                      <div>
                        <strong>
                          {item.venueName} · {item.courtName}
                        </strong>
                        <span>
                          {item.date} · {item.slotLabel} · {formatClp(item.totalClp || 0)} ·{' '}
                          {isCancelled ? 'CANCELADA' : item.bookingCode}
                        </span>
                      </div>
                      {!isCancelled && (
                        <div className={styles.historyBtns}>
                          <button
                            type="button"
                            className={styles.historyBtn}
                            onClick={() => handleOpenBookingQr(item.id)}
                          >
                            QR
                          </button>
                          <button
                            type="button"
                            className={styles.historyCancelBtn}
                            title="Cancelar reserva y liberar franja (UC04)"
                            onClick={() => handleCancelBooking(item.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </aside>
      </div>

      {/* Comprobante digital post-pago (Ley N.° 19.496) */}
      {receiptModal && (
        <div className={styles.modalOverlay} role="dialog" aria-modal="true" aria-label="Comprobante de reserva">
          <div className={styles.modalCard}>
            <div className={styles.modalHeader}>
              <span className={styles.stepLabel}>COMPROBANTE ELECTRÓNICO · LEY 19.496</span>
              <h3>Pago Aprobado y Reserva Confirmada</h3>
            </div>
            <dl className={styles.receiptGrid}>
              <div>
                <dt>Código de reserva</dt>
                <dd>{receiptModal.booking.bookingCode}</dd>
              </div>
              <div>
                <dt>Referencia pasarela</dt>
                <dd>{receiptModal.payment.refPasarela}</dd>
              </div>
              <div>
                <dt>Pasarela</dt>
                <dd>{receiptModal.payment.pasarela}</dd>
              </div>
              <div>
                <dt>Monto pagado</dt>
                <dd>{formatClp(receiptModal.payment.monto)}</dd>
              </div>
              <div>
                <dt>Recinto y cancha</dt>
                <dd>
                  {receiptModal.booking.venueName} · {receiptModal.booking.courtName}
                </dd>
              </div>
              <div>
                <dt>Fecha y horario</dt>
                <dd>
                  {receiptModal.booking.date} · {receiptModal.booking.slotLabel}
                </dd>
              </div>
            </dl>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.releaseBtn}
                onClick={() => window.print()}
              >
                <FileText size={14} />
                <span>Imprimir comprobante</span>
              </button>
              <button
                type="button"
                className={styles.confirmBtn}
                onClick={() => {
                  const id = receiptModal.booking.id;
                  setReceiptModal(null);
                  handleOpenBookingQr(id);
                }}
              >
                <QrCode size={16} />
                <span>Ir a mi Pase QR</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
