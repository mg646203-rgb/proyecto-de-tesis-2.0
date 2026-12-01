-- Esquema relacional PostgreSQL 16 para CanCha Smart-Complex
-- Basado en la Figura 3.6 y Tabla 10.4 (Anexo D) del Informe ES2.

CREATE TABLE IF NOT EXISTS dueno (
  id_dueno SERIAL PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL,
  rut VARCHAR(16) NOT NULL UNIQUE,
  correo VARCHAR(160) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  mfa_habilitado BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cancha (
  id_cancha SERIAL PRIMARY KEY,
  id_dueno INTEGER NOT NULL REFERENCES dueno(id_dueno) ON DELETE CASCADE,
  nombre VARCHAR(120) NOT NULL,
  tipo VARCHAR(80) NOT NULL DEFAULT 'baby fútbol',
  techada BOOLEAN NOT NULL DEFAULT FALSE,
  dimensiones VARCHAR(80) NOT NULL DEFAULT '30m x 45m',
  potencia_luz_kw NUMERIC(4,2) NOT NULL DEFAULT 0.50
);

CREATE TABLE IF NOT EXISTS regla_precio (
  id_regla SERIAL PRIMARY KEY,
  id_cancha INTEGER NOT NULL REFERENCES cancha(id_cancha) ON DELETE CASCADE,
  precio_base INTEGER NOT NULL,
  precio_min INTEGER NOT NULL,
  precio_max INTEGER NOT NULL,
  vigente_desde DATE NOT NULL DEFAULT CURRENT_DATE,
  -- Validación CP-02: precio_min <= precio_base <= precio_max
  CONSTRAINT chk_regla_precio_limites CHECK (
    precio_min > 0 AND precio_min <= precio_base AND precio_base <= precio_max
  )
);

CREATE TABLE IF NOT EXISTS franja (
  id_franja SERIAL PRIMARY KEY,
  id_cancha INTEGER NOT NULL REFERENCES cancha(id_cancha) ON DELETE CASCADE,
  dia_semana SMALLINT NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
  hora_inicio TIME NOT NULL,
  hora_fin TIME NOT NULL,
  tipo VARCHAR(10) NOT NULL CHECK (tipo IN ('pico', 'valle')),
  CONSTRAINT chk_franja_horas CHECK (hora_inicio < hora_fin)
);

CREATE TABLE IF NOT EXISTS usuario (
  id_usuario SERIAL PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL,
  correo VARCHAR(160) NOT NULL UNIQUE,
  telefono VARCHAR(32) NOT NULL,
  password_hash TEXT NOT NULL,
  rol VARCHAR(20) NOT NULL DEFAULT 'player' CHECK (rol IN ('player', 'staff', 'owner')),
  consentimiento_legal BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reserva (
  id_reserva SERIAL PRIMARY KEY,
  id_franja INTEGER NOT NULL REFERENCES franja(id_franja),
  id_usuario INTEGER NOT NULL REFERENCES usuario(id_usuario),
  fecha DATE NOT NULL,
  estado VARCHAR(20) NOT NULL CHECK (estado IN ('bloqueada', 'confirmada', 'liberada')),
  codigo_qr VARCHAR(64) NOT NULL UNIQUE,
  expira_bloqueo_en TIMESTAMPTZ,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Validación CP-01: reserva atómica única por franja y fecha cuando está activa
  CONSTRAINT uq_reserva_franja_fecha UNIQUE (id_franja, fecha)
);

CREATE TABLE IF NOT EXISTS pago (
  id_pago SERIAL PRIMARY KEY,
  id_reserva INTEGER NOT NULL UNIQUE REFERENCES reserva(id_reserva) ON DELETE CASCADE,
  monto INTEGER NOT NULL CHECK (monto > 0),
  estado VARCHAR(20) NOT NULL CHECK (estado IN ('pendiente', 'aprobado', 'rechazado')),
  pasarela VARCHAR(40) NOT NULL DEFAULT 'Webpay Plus',
  ref_pasarela VARCHAR(100) NOT NULL,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dispositivo (
  id_dispositivo SERIAL PRIMARY KEY,
  id_cancha INTEGER NOT NULL REFERENCES cancha(id_cancha) ON DELETE CASCADE,
  codigo_hardware VARCHAR(64) NOT NULL UNIQUE,
  tipo VARCHAR(40) NOT NULL CHECK (tipo IN ('ESP32', 'LECTOR_QR', 'SENSOR_PIR', 'RELE_2CH')),
  estado VARCHAR(20) NOT NULL DEFAULT 'online'
);

CREATE TABLE IF NOT EXISTS evento_acceso (
  id_evento SERIAL PRIMARY KEY,
  id_dispositivo INTEGER NOT NULL REFERENCES dispositivo(id_dispositivo) ON DELETE CASCADE,
  tipo VARCHAR(40) NOT NULL,
  detalle TEXT,
  fecha_hora TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS incidencia (
  id_incidencia SERIAL PRIMARY KEY,
  id_cancha INTEGER NOT NULL REFERENCES cancha(id_cancha) ON DELETE CASCADE,
  severidad VARCHAR(16) NOT NULL CHECK (severidad IN ('Crítica', 'Alta', 'Media', 'Baja')),
  titulo VARCHAR(160) NOT NULL,
  descripcion TEXT NOT NULL,
  estado VARCHAR(24) NOT NULL DEFAULT 'Abierta',
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
