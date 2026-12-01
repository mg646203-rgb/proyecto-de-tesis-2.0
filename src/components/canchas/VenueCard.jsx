import { ArrowUpRight, MapPin, Navigation, Phone, Sun, Umbrella } from 'lucide-react';
import { formatClp } from '../../services/api';
import styles from './VenueCard.module.css';

export function VenueCard({ court, featured = false, onReserve }) {
  const isAvailable = court.status === 'Disponible';
  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${court.lat},${court.lng}`;
  const wazeUrl = `https://waze.com/ul?ll=${court.lat},${court.lng}&navigate=yes`;

  return (
    <article className={`${styles.card} ${featured ? styles.cardFeatured : ''}`}>
      {/* Esquema técnico de cancha */}
      <div className={styles.blueprintPane}>
        <div className={styles.blueprintTop}>
          <span className={`${styles.statusPill} ${isAvailable ? styles.statusFree : styles.statusBusy}`}>
            <span className={styles.statusDot} />
            <span>{court.status}</span>
          </span>
          <span className={styles.roofTag}>
            {court.isCovered ? <Umbrella size={12} /> : <Sun size={12} />}
            <span>{court.roofType}</span>
          </span>
        </div>

        <svg
          viewBox="0 0 260 120"
          className={styles.pitchSvg}
          aria-hidden="true"
        >
          <rect
            x="10"
            y="10"
            width="240"
            height="100"
            rx="4"
            fill="none"
            stroke="rgba(163, 230, 53, 0.25)"
            strokeWidth="1.2"
          />
          <line
            x1="130"
            y1="10"
            x2="130"
            y2="110"
            stroke="rgba(255, 255, 255, 0.14)"
            strokeWidth="1"
          />
          <circle
            cx="130"
            cy="60"
            r="20"
            fill="none"
            stroke="rgba(255, 255, 255, 0.14)"
            strokeWidth="1"
          />
          <circle cx="130" cy="60" r="2" fill="#A3E635" />
          <rect
            x="10"
            y="34"
            width="28"
            height="52"
            fill="none"
            stroke="rgba(255, 255, 255, 0.14)"
            strokeWidth="1"
          />
          <rect
            x="222"
            y="34"
            width="28"
            height="52"
            fill="none"
            stroke="rgba(255, 255, 255, 0.14)"
            strokeWidth="1"
          />
          {/* Marcadores de torres LED */}
          <circle cx="16" cy="16" r="2.5" fill="rgba(163, 230, 53, 0.7)" />
          <circle cx="244" cy="16" r="2.5" fill="rgba(163, 230, 53, 0.7)" />
          <circle cx="16" cy="104" r="2.5" fill="rgba(163, 230, 53, 0.7)" />
          <circle cx="244" cy="104" r="2.5" fill="rgba(163, 230, 53, 0.7)" />
        </svg>

        <div className={styles.blueprintMeta}>
          <span>{court.dimensions}</span>
          <span>
            {court.lat.toFixed(4)}, {court.lng.toFixed(4)}
          </span>
        </div>
      </div>

      {/* Información y acciones */}
      <div className={styles.contentPane}>
        <div className={styles.headerRow}>
          <div>
            <span className={styles.comunaLine}>
              {court.comuna} · {court.sector}
            </span>
            <h2 className={styles.title}>
              {court.venueName} · {court.name}
            </h2>
          </div>
          <div className={styles.priceBlock}>
            <span className={styles.priceAmount}>
              {formatClp(court.valleyPriceClp ?? court.pricePerHourClp)}
            </span>
            <span className={styles.priceUnit}>
              valle · pico {formatClp(court.peakPriceClp ?? court.pricePerHourClp)}
            </span>
          </div>
        </div>

        <p className={styles.specLine}>
          {court.name} · {court.roofType} · {court.surface}
        </p>

        <div className={styles.addressBlock}>
          <MapPin size={15} />
          <div>
            <span>{court.address}</span>
            <span className={styles.phoneLine}>
              <Phone size={11} /> {court.phone}
            </span>
          </div>
        </div>

        <div className={styles.amenities}>
          {court.amenities.map((item) => (
            <span key={item} className={styles.amenityTag}>
              {item}
            </span>
          ))}
        </div>

        <div className={styles.actionsRow}>
          <div className={styles.gpsLinks}>
            <a
              href={googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.gpsBtn}
            >
              <span>Google Maps</span>
              <ArrowUpRight size={13} />
            </a>
            <a
              href={wazeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.gpsBtn}
            >
              <Navigation size={12} />
              <span>Waze</span>
            </a>
          </div>

          <button
            type="button"
            className={styles.reserveBtn}
            onClick={() => onReserve(court.venueId, court.id)}
          >
            <span>Reservar cancha</span>
            <ArrowUpRight size={15} />
          </button>
        </div>
      </div>
    </article>
  );
}
