import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RotateCcw, Search } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { VenueCard } from '../components/canchas/VenueCard';
import { useReservas } from '../context/ReservasContext';
import { NUBLE_COMUNAS } from '../services/api';
import styles from './CanchasPage.module.css';

export function CanchasPage() {
  const { courts, selectCourtForBooking } = useReservas();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [comunaFilter, setComunaFilter] = useState('Todas');
  const [roofFilter, setRoofFilter] = useState('Todas');

  const comunas = useMemo(() => ['Todas', ...NUBLE_COMUNAS], []);

  const filteredCourts = useMemo(() => {
    const cleanQuery = query.trim().toLowerCase();
    return courts.filter((court) => {
      const matchesQuery =
        !cleanQuery ||
        court.venueName.toLowerCase().includes(cleanQuery) ||
        court.name.toLowerCase().includes(cleanQuery) ||
        court.address.toLowerCase().includes(cleanQuery) ||
        court.comuna.toLowerCase().includes(cleanQuery) ||
        court.sector.toLowerCase().includes(cleanQuery);

      const matchesComuna = comunaFilter === 'Todas' || court.comuna === comunaFilter;
      const matchesRoof = roofFilter === 'Todas' || court.roofType === roofFilter;

      return matchesQuery && matchesComuna && matchesRoof;
    });
  }, [courts, query, comunaFilter, roofFilter]);

  const handleReserveClick = (venueId, courtId) => {
    selectCourtForBooking(venueId, courtId);
    navigate('/reservar');
  };

  const resetFilters = () => {
    setQuery('');
    setComunaFilter('Todas');
    setRoofFilter('Todas');
  };

  const hasActiveFilters = query.trim() !== '' || comunaFilter !== 'Todas' || roofFilter !== 'Todas';

  return (
    <AppShell
      title="Recintos en Ñuble"
      subtitle="Complejo piloto CanCha Smart-Complex y recintos de baby fútbol en Ñuble con tarificación dinámica (valle / pico), pago en línea y acceso QR IoT."
    >
      <section className={styles.controlBar} aria-label="Filtros por comuna y tipo">
        <div className={styles.comunaTabs} role="tablist" aria-label="Filtrar por comuna">
          {comunas.map((c) => (
            <button
              key={c}
              type="button"
              role="tab"
              aria-selected={comunaFilter === c}
              className={`${styles.comunaTab} ${comunaFilter === c ? styles.comunaActive : ''}`}
              onClick={() => setComunaFilter(c)}
            >
              {c}
            </button>
          ))}
        </div>

        <div className={styles.rightControls}>
          <div className={styles.roofGroup} role="group" aria-label="Tipo de cancha">
            {['Todas', 'Techada', 'Descubierta'].map((type) => (
              <button
                key={type}
                type="button"
                className={`${styles.roofBtn} ${roofFilter === type ? styles.roofActive : ''}`}
                onClick={() => setRoofFilter(type)}
              >
                {type}
              </button>
            ))}
          </div>

          <div className={styles.searchWrap}>
            <Search size={15} className={styles.searchIcon} />
            <input
              type="search"
              className={styles.searchInput}
              placeholder="Buscar recinto o sector..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Buscar recinto o sector"
            />
          </div>
        </div>
      </section>

      <div className={styles.resultsBar}>
        <span className={styles.resultsCount}>
          {filteredCourts.length} {filteredCourts.length === 1 ? 'cancha' : 'canchas'} disponibles
          para explorar
        </span>

        {hasActiveFilters && (
          <button type="button" className={styles.resetBtn} onClick={resetFilters}>
            <RotateCcw size={13} />
            <span>Restablecer</span>
          </button>
        )}
      </div>

      {filteredCourts.length === 0 ? (
        <div className={styles.emptyState}>
          <h2>Sin resultados para esta combinación</h2>
          <p>Prueba eligiendo otra comuna o cambiando el filtro de techada/descubierta.</p>
          <button type="button" className={styles.emptyResetBtn} onClick={resetFilters}>
            Ver todos los recintos
          </button>
        </div>
      ) : (
        <section className={styles.bentoGrid} aria-label="Listado de canchas en Ñuble">
          {filteredCourts.map((court, idx) => (
            <VenueCard
              key={court.id}
              court={court}
              featured={idx === 0 && filteredCourts.length > 1}
              onReserve={handleReserveClick}
            />
          ))}
        </section>
      )}
    </AppShell>
  );
}
