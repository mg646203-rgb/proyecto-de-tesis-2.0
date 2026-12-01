import { NavLink, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  CalendarClock,
  LogOut,
  MapPin,
  QrCode,
  ShieldCheck,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useReservas } from '../../context/ReservasContext';
import { ROLE_LABELS } from '../../services/api';
import styles from './AppShell.module.css';

export function AppShell({ title, subtitle, actions, children }) {
  const { user, role, logout } = useAuth();
  const { activeBooking } = useReservas();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className={styles.page}>
      <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          <div className={styles.brand}>
            <div className={styles.brandMark} aria-hidden="true">
              <span>C</span>
              <span className={styles.brandCorner} />
            </div>
            <span className={styles.brandText}>CanCha Smart</span>
          </div>

          <nav className={styles.nav} aria-label="Navegación principal">
            {role === 'player' && (
              <>
                <NavLink
                  to="/canchas"
                  className={({ isActive }) =>
                    `${styles.navLink} ${isActive ? styles.navActive : ''}`
                  }
                >
                  <MapPin size={14} />
                  <span>Recintos</span>
                </NavLink>
                <NavLink
                  to="/reservar"
                  className={({ isActive }) =>
                    `${styles.navLink} ${isActive ? styles.navActive : ''}`
                  }
                >
                  <CalendarClock size={14} />
                  <span>Reservar</span>
                </NavLink>
                <NavLink
                  to="/mi-acceso-qr"
                  className={({ isActive }) =>
                    `${styles.navLink} ${isActive ? styles.navActive : ''}`
                  }
                >
                  <QrCode size={14} />
                  <span>Pase QR e IoT</span>
                  {activeBooking && <span className={styles.activePassDot} title="Reserva activa" />}
                </NavLink>
              </>
            )}

            {role === 'owner' && (
              <>
                <NavLink
                  to="/panel-dueno"
                  className={({ isActive }) =>
                    `${styles.navLink} ${isActive ? styles.navActive : ''}`
                  }
                >
                  <BarChart3 size={14} />
                  <span>Panel Dueño X</span>
                </NavLink>
                <NavLink
                  to="/canchas"
                  className={({ isActive }) =>
                    `${styles.navLink} ${isActive ? styles.navActive : ''}`
                  }
                >
                  <MapPin size={14} />
                  <span>Recintos</span>
                </NavLink>
                <NavLink
                  to="/mi-acceso-qr"
                  className={({ isActive }) =>
                    `${styles.navLink} ${isActive ? styles.navActive : ''}`
                  }
                >
                  <QrCode size={14} />
                  <span>Consola ESP32</span>
                </NavLink>
                <NavLink
                  to="/operacion"
                  className={({ isActive }) =>
                    `${styles.navLink} ${isActive ? styles.navActive : ''}`
                  }
                >
                  <Wrench size={14} />
                  <span>Respaldo e Incidencias</span>
                </NavLink>
              </>
            )}

            {role === 'staff' && (
              <>
                <NavLink
                  to="/operacion"
                  className={({ isActive }) =>
                    `${styles.navLink} ${isActive ? styles.navActive : ''}`
                  }
                >
                  <Wrench size={14} />
                  <span>Operación y Respaldo</span>
                </NavLink>
                <NavLink
                  to="/mi-acceso-qr"
                  className={({ isActive }) =>
                    `${styles.navLink} ${isActive ? styles.navActive : ''}`
                  }
                >
                  <QrCode size={14} />
                  <span>Consola ESP32</span>
                </NavLink>
              </>
            )}
          </nav>

          <div className={styles.userArea}>
            <div className={styles.userChip} title={`Rol: ${ROLE_LABELS[role] || role}`}>
              {role === 'owner' ? <ShieldCheck size={14} /> : <UserCheck size={14} />}
              <span>
                {user?.fullName || user?.email} · {ROLE_LABELS[role] || 'Usuario'}
              </span>
            </div>
            <button type="button" className={styles.logoutBtn} onClick={handleLogout}>
              <LogOut size={14} />
              <span>Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main className={styles.main}>
        {(title || actions) && (
          <div className={styles.pageHeader}>
            <div>
              {title && <h1 className={styles.pageTitle}>{title}</h1>}
              {subtitle && <p className={styles.pageSubtitle}>{subtitle}</p>}
            </div>
            {actions && <div className={styles.pageActions}>{actions}</div>}
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
