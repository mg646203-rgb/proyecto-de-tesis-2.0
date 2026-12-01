import { useMemo } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { formatClp, venuesApi } from '../../services/api';
import styles from './AuthLayout.module.css';

export function AuthLayout({ children, sideTitle, sideSubtitle }) {
  const liveSnapshot = useMemo(() => venuesApi.getLiveChillanSnapshot(), []);

  return (
    <div className={styles.wrapper}>
      <aside className={styles.hudPanel} aria-label="Disponibilidad en vivo en Chillán">
        <div className={styles.hudInner}>
          <div className={styles.brandRow}>
            <div className={styles.brandMark} aria-hidden="true">
              <span>C</span>
              <span className={styles.brandCorner} />
            </div>
            <span className={styles.brandName}>CanCha Smart-Complex</span>
          </div>

          <div className={styles.heroBlock}>
            <div className={styles.statusTag}>
              <span className={styles.liveDot} />
              <span>CHILLÁN &amp; ÑUBLE · DISPONIBILIDAD EN VIVO</span>
            </div>
            <h1 className={styles.heroTitle}>{sideTitle}</h1>
            <p className={styles.heroSubtitle}>{sideSubtitle}</p>
          </div>

          <div className={styles.boardCard}>
            <div className={styles.boardHeader}>
              <span>TABLERO DE CANCHAS · HOY (VALLE)</span>
              <span>08:00 – 23:00</span>
            </div>

            <ul className={styles.boardList}>
              {liveSnapshot.map((row) => (
                <li key={row.venueId} className={styles.boardRow}>
                  <div className={styles.boardVenue}>
                    <strong>{row.name}</strong>
                    <span>
                      {row.comuna} · {row.courtLabel}
                    </span>
                  </div>
                  <div className={styles.boardMetrics}>
                    <span className={styles.slotsChip}>
                      {row.freeSlots} bloques libres
                    </span>
                    <span className={styles.monoMeta}>
                      Próx. {row.nextSlot || '23:00'} · {formatClp(row.priceClp)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>

            <div className={styles.boardFooter}>
              <span>Chillán · Chillán Viejo · San Carlos · Coihueco</span>
              <span className={styles.footerBadge}>
                <span>Acceso QR en puerta</span>
                <ArrowUpRight size={13} />
              </span>
            </div>
          </div>
        </div>
      </aside>

      <main className={styles.formPanel}>
        <div className={styles.formContainer}>{children}</div>
      </main>
    </div>
  );
}
