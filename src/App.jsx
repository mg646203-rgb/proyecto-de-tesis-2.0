import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ReservasProvider } from './context/ReservasContext';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { PublicOnlyRoute } from './components/auth/PublicOnlyRoute';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { CanchasPage } from './pages/CanchasPage';
import { ReservarPage } from './pages/ReservarPage';
import { AccesoQrPage } from './pages/AccesoQrPage';
import { OwnerDashboardPage } from './pages/OwnerDashboardPage';
import { StaffOperacionPage } from './pages/StaffOperacionPage';

function RoleHomeRedirect() {
  const { homeRoute } = useAuth();
  return <Navigate to={homeRoute} replace />;
}

export function App() {
  return (
    <AuthProvider>
      <ReservasProvider>
        <BrowserRouter>
          <Routes>
            {/* Rutas públicas exclusivas para usuarios no autenticados */}
            <Route element={<PublicOnlyRoute />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/registro" element={<RegisterPage />} />
            </Route>

            {/* Rutas de Jugador (y consulta de recintos/consola) */}
            <Route element={<ProtectedRoute allowedRoles={['player', 'owner']} />}>
              <Route path="/canchas" element={<CanchasPage />} />
            </Route>

            <Route element={<ProtectedRoute allowedRoles={['player']} />}>
              <Route path="/reservar" element={<ReservarPage />} />
            </Route>

            <Route element={<ProtectedRoute allowedRoles={['player', 'owner', 'staff']} />}>
              <Route path="/mi-acceso-qr" element={<AccesoQrPage />} />
            </Route>

            {/* Ruta exclusiva Dueño X (CP-06) */}
            <Route element={<ProtectedRoute allowedRoles={['owner']} />}>
              <Route path="/panel-dueno" element={<OwnerDashboardPage />} />
            </Route>

            {/* Ruta Operación en Predio: Funcionario y Dueño X */}
            <Route element={<ProtectedRoute allowedRoles={['staff', 'owner']} />}>
              <Route path="/operacion" element={<StaffOperacionPage />} />
            </Route>

            {/* Redirecciones por defecto según rol */}
            <Route path="/" element={<RoleHomeRedirect />} />
            <Route path="*" element={<RoleHomeRedirect />} />
          </Routes>
        </BrowserRouter>
      </ReservasProvider>
    </AuthProvider>
  );
}

export default App;
