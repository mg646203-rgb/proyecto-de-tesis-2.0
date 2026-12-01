import { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { qrAccessApi } from '../../services/api';
import styles from './QrPassPanel.module.css';

const TOKEN_TTL_SECONDS = 30;

export function QrPassPanel({ booking, accessStatus }) {
  const [rotatingToken, setRotatingToken] = useState(() =>
    qrAccessApi.generateRotatingToken(booking.bookingCode)
  );
  const [secondsLeft, setSecondsLeft] = useState(TOKEN_TTL_SECONDS);

  useEffect(() => {
    setRotatingToken(qrAccessApi.generateRotatingToken(booking.bookingCode));
    setSecondsLeft(TOKEN_TTL_SECONDS);

    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRotatingToken(qrAccessApi.generateRotatingToken(booking.bookingCode));
          return TOKEN_TTL_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [booking.bookingCode]);

  const qrPayload = useMemo(
    () =>
      JSON.stringify({
        v: 3,
        bookingCode: booking.bookingCode,
        userId: booking.userId,
        venueId: booking.venueId,
        courtId: booking.courtId,
        comuna: booking.comuna,
        date: booking.date,
        slot: booking.slotLabel,
        token: rotatingToken,
      }),
    [booking, rotatingToken]
  );

  const progressPct = Math.round((secondsLeft / TOKEN_TTL_SECONDS) * 100);

  const statusMeta =
    accessStatus === 'active'
      ? { label: 'EN CANCHA', cls: styles.badgeActive }
      : accessStatus === 'ended'
        ? { label: 'FINALIZADO', cls: styles.badgeEnded }
        : { label: 'LISTO PARA INGRESO', cls: styles.badgeLocked };

  const handleManualRotate = () => {
    setRotatingToken(qrAccessApi.generateRotatingToken(booking.bookingCode));
    setSecondsLeft(TOKEN_TTL_SECONDS);
  };

  return (
    <section className={styles.walletCard} aria-label="Pase Digital QR">
      <div className={styles.ticketHeader}>
        <div>
          <span className={styles.kicker}>PASE DE ACCESO · {booking.comuna.toUpperCase()}</span>
          <h2 className={styles.code}>{booking.bookingCode}</h2>
        </div>
        <span className={`${styles.statusBadge} ${statusMeta.cls}`}>{statusMeta.label}</span>
      </div>

      <div className={styles.qrStage}>
        <div className={styles.qrReticle}>
          <div className={styles.qrBox}>
            <QRCodeSVG
              value={qrPayload}
              size={196}
              bgColor="#ffffff"
              fgColor="#090a0f"
              level="M"
              includeMargin={false}
            />
          </div>
        </div>
        <p className={styles.qrHint}>
          Presenta este código en el lector de entrada para liberar puerta e iluminación.
        </p>
      </div>

      {/* Línea de corte estilo ticket */}
      <div className={styles.perforation} aria-hidden="true">
        <span className={styles.notchLeft} />
        <span className={styles.dashLine} />
        <span className={styles.notchRight} />
      </div>

      <div className={styles.tokenBar}>
        <div className={styles.tokenTop}>
          <div className={styles.tokenLabel}>
            <ShieldCheck size={14} />
            <span>TOKEN</span>
            <code>{rotatingToken}</code>
          </div>
          <button
            type="button"
            className={styles.rotateBtn}
            onClick={handleManualRotate}
            title="Renovar token"
          >
            <RefreshCw size={12} />
            <span>{String(secondsLeft).padStart(2, '0')}s</span>
          </button>
        </div>
        <div className={styles.progressTrack} aria-hidden="true">
          <div className={styles.progressFill} style={{ width: `${progressPct}%` }} />
        </div>
      </div>

      <dl className={styles.stubGrid}>
        <div className={styles.stubItem}>
          <dt>RECINTO</dt>
          <dd>{booking.venueName}</dd>
        </div>
        <div className={styles.stubItem}>
          <dt>CANCHA</dt>
          <dd>
            {booking.courtName} · {booking.roofType}
          </dd>
        </div>
        <div className={styles.stubItem}>
          <dt>TITULAR</dt>
          <dd>{booking.userName}</dd>
        </div>
        <div className={styles.stubItem}>
          <dt>FECHA / BLOQUE</dt>
          <dd className={styles.monoVal}>
            {booking.date} · {booking.slotLabel}
          </dd>
        </div>
      </dl>
    </section>
  );
}
