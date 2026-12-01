import { useEffect, useRef, useState } from 'react';
import styles from './ThermalPitchCanvas.module.css';

const HEAT_W = 180;
const HEAT_H = 108;
const COOL_DOWN_MS = 3500;
const WARM_UP_MS = 850;

// Precalcula paleta térmica: Verde Lima -> Amarillo -> Naranja -> Rojo térmico
function buildThermalLut() {
  const lut = new Uint8ClampedArray(256 * 4);
  const stops = [
    { pos: 0, r: 9, g: 10, b: 15, a: 0 },
    { pos: 14, r: 132, g: 204, b: 22, a: 15 },
    { pos: 85, r: 163, g: 230, b: 53, a: 150 },
    { pos: 145, r: 250, g: 204, b: 21, a: 200 },
    { pos: 205, r: 251, g: 146, b: 60, a: 228 },
    { pos: 255, r: 239, g: 68, b: 68, a: 245 },
  ];

  for (let i = 0; i < 256; i += 1) {
    let lower = stops[0];
    let upper = stops[stops.length - 1];
    for (let s = 0; s < stops.length - 1; s += 1) {
      if (i >= stops[s].pos && i <= stops[s + 1].pos) {
        lower = stops[s];
        upper = stops[s + 1];
        break;
      }
    }
    const range = Math.max(1, upper.pos - lower.pos);
    const t = (i - lower.pos) / range;
    const offset = i * 4;
    lut[offset] = Math.round(lower.r + (upper.r - lower.r) * t);
    lut[offset + 1] = Math.round(lower.g + (upper.g - lower.g) * t);
    lut[offset + 2] = Math.round(lower.b + (upper.b - lower.b) * t);
    lut[offset + 3] = Math.round(lower.a + (upper.a - lower.a) * t);
  }
  return lut;
}

const THERMAL_LUT = buildThermalLut();

function createInitialPlayers() {
  return [
    // Equipo Norte (5 jugadores: 1 arquero + 4 de campo)
    { id: 0, role: 'gk-north', x: 0.1, y: 0.5, vx: 0, vy: 0, phase: 0.2, homeX: 0.1, homeY: 0.5 },
    { id: 1, role: 'field', x: 0.28, y: 0.26, vx: 0.02, vy: 0.01, phase: 1.1, homeX: 0.34, homeY: 0.26 },
    { id: 2, role: 'field', x: 0.36, y: 0.72, vx: -0.01, vy: 0.02, phase: 2.3, homeX: 0.36, homeY: 0.72 },
    { id: 3, role: 'field', x: 0.48, y: 0.42, vx: 0.02, vy: -0.02, phase: 3.4, homeX: 0.54, homeY: 0.42 },
    { id: 4, role: 'field', x: 0.62, y: 0.64, vx: -0.02, vy: 0.01, phase: 4.1, homeX: 0.64, homeY: 0.62 },
    // Equipo Sur (5 jugadores: 1 arquero + 4 de campo)
    { id: 5, role: 'gk-south', x: 0.9, y: 0.5, vx: 0, vy: 0, phase: 0.9, homeX: 0.9, homeY: 0.5 },
    { id: 6, role: 'field', x: 0.72, y: 0.3, vx: -0.02, vy: 0.02, phase: 1.8, homeX: 0.68, homeY: 0.3 },
    { id: 7, role: 'field', x: 0.66, y: 0.75, vx: 0.01, vy: -0.02, phase: 2.9, homeX: 0.65, homeY: 0.74 },
    { id: 8, role: 'field', x: 0.52, y: 0.58, vx: -0.02, vy: -0.01, phase: 4.8, homeX: 0.48, homeY: 0.56 },
    { id: 9, role: 'field', x: 0.38, y: 0.4, vx: 0.02, vy: 0.02, phase: 5.5, homeX: 0.38, homeY: 0.38 },
  ];
}

function classifyHotZone(players) {
  let north = 0;
  let center = 0;
  let south = 0;

  players.forEach((p) => {
    if (p.role !== 'field') return;
    if (p.x < 0.36) north += 1;
    else if (p.x > 0.64) south += 1;
    else center += 1;
  });

  if (north >= center && north >= south && north >= 3) return 'Área Norte';
  if (south >= center && south >= north && south >= 3) return 'Área Sur';
  return 'Medio campo';
}

function classifyOccupancy(players, intensity) {
  if (intensity < 0.06) return 'Sin ocupación';
  if (intensity < 0.45) return 'Baja';

  let maxCluster = 0;
  for (let i = 0; i < players.length; i += 1) {
    let neighbors = 0;
    for (let j = 0; j < players.length; j += 1) {
      const dx = players[i].x - players[j].x;
      const dy = players[i].y - players[j].y;
      if (dx * dx + dy * dy < 0.045) neighbors += 1;
    }
    if (neighbors > maxCluster) maxCluster = neighbors;
  }

  if (maxCluster >= 5) return 'Alta';
  if (maxCluster >= 3) return 'Media';
  return 'Baja';
}

export function ThermalPitchCanvas({
  isActive,
  telemetrySource,
  onTelemetryChange,
}) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const isActiveRef = useRef(isActive);
  const onTelemetryRef = useRef(onTelemetryChange);
  const wakeLoopRef = useRef(null);

  const [metrics, setMetrics] = useState(() => ({
    sensorState: isActive ? 'ACTIVO' : 'EN ESPERA',
    occupancy: isActive ? 'Media' : 'Sin ocupación',
    hotZone: isActive ? 'Medio campo' : '—',
    surfaceTempC: isActive ? 23.6 : 14.2,
    activePlayers: isActive ? 10 : 0,
  }));

  useEffect(() => {
    isActiveRef.current = isActive;
    if (wakeLoopRef.current) {
      wakeLoopRef.current();
    }
  }, [isActive]);

  useEffect(() => {
    onTelemetryRef.current = onTelemetryChange;
  }, [onTelemetryChange]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return undefined;

    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const heatCanvas = document.createElement('canvas');
    heatCanvas.width = HEAT_W;
    heatCanvas.height = HEAT_H;
    const heatCtx = heatCanvas.getContext('2d', { willReadFrequently: true });

    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = HEAT_W;
    colorCanvas.height = HEAT_H;
    const colorCtx = colorCanvas.getContext('2d');

    const players = createInitialPlayers();
    const ballFocus = { x: 0.5, y: 0.5, vx: 0.08, vy: 0.05 };

    let heatIntensity = isActiveRef.current ? 1 : 0;
    let rafId = null;
    let lastTimestamp = performance.now();
    let lastMetricsPush = 0;

    function syncCanvasSize() {
      const rect = container.getBoundingClientRect();
      const width = Math.max(300, Math.round(rect.width));
      const height = Math.round(width * 0.56);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { width, height };
    }

    let dims = syncCanvasSize();

    const resizeObserver = new ResizeObserver(() => {
      dims = syncCanvasSize();
      drawFrame(0, performance.now());
    });
    resizeObserver.observe(container);

    function stepSimulation(dtSec, timeSec) {
      // Punto de atención del juego desplazándose entre áreas y medio campo
      ballFocus.x = 0.5 + Math.sin(timeSec * 0.42) * 0.28 + Math.cos(timeSec * 0.19) * 0.08;
      ballFocus.y = 0.5 + Math.cos(timeSec * 0.53) * 0.27;

      players.forEach((p) => {
        if (p.role === 'gk-north') {
          p.x = 0.095 + Math.sin(timeSec * 1.1 + p.phase) * 0.018;
          p.y = 0.5 + Math.sin(timeSec * 0.9 + p.phase) * 0.13;
          return;
        }
        if (p.role === 'gk-south') {
          p.x = 0.905 + Math.cos(timeSec * 1.1 + p.phase) * 0.018;
          p.y = 0.5 + Math.cos(timeSec * 0.85 + p.phase) * 0.13;
          return;
        }

        const pullX = (ballFocus.x * 0.58 + p.homeX * 0.42 - p.x) * 1.15;
        const pullY = (ballFocus.y * 0.55 + p.homeY * 0.45 - p.y) * 1.15;
        const wanderX = Math.sin(timeSec * 1.7 + p.phase * 2.1) * 0.07;
        const wanderY = Math.cos(timeSec * 1.5 + p.phase * 1.7) * 0.08;

        p.vx = (p.vx + (pullX + wanderX) * dtSec) * 0.92;
        p.vy = (p.vy + (pullY + wanderY) * dtSec) * 0.92;

        p.x = Math.min(0.88, Math.max(0.12, p.x + p.vx * dtSec));
        p.y = Math.min(0.89, Math.max(0.11, p.y + p.vy * dtSec));
      });
    }

    function renderHeatLayer() {
      heatCtx.clearRect(0, 0, HEAT_W, HEAT_H);
      if (heatIntensity <= 0.005) return;

      const padX = HEAT_W * 0.07;
      const padY = HEAT_H * 0.12;
      const innerW = HEAT_W - padX * 2;
      const innerH = HEAT_H - padY * 2;

      heatCtx.save();
      heatCtx.globalCompositeOperation = 'lighter';

      players.forEach((p) => {
        const px = padX + p.x * innerW;
        const py = padY + p.y * innerH;
        const radius = p.role === 'field' ? 20 : 16;
        const coreAlpha = (p.role === 'field' ? 0.56 : 0.44) * heatIntensity;

        const grad = heatCtx.createRadialGradient(px, py, 1, px, py, radius);
        grad.addColorStop(0, `rgba(255, 255, 255, ${coreAlpha})`);
        grad.addColorStop(0.45, `rgba(255, 255, 255, ${coreAlpha * 0.55})`);
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

        heatCtx.fillStyle = grad;
        heatCtx.beginPath();
        heatCtx.arc(px, py, radius, 0, Math.PI * 2);
        heatCtx.fill();
      });

      heatCtx.restore();

      const src = heatCtx.getImageData(0, 0, HEAT_W, HEAT_H);
      const dst = colorCtx.createImageData(HEAT_W, HEAT_H);
      const sData = src.data;
      const dData = dst.data;

      for (let i = 0; i < sData.length; i += 4) {
        const val = Math.min(255, sData[i]);
        const lutIdx = val * 4;
        dData[i] = THERMAL_LUT[lutIdx];
        dData[i + 1] = THERMAL_LUT[lutIdx + 1];
        dData[i + 2] = THERMAL_LUT[lutIdx + 2];
        dData[i + 3] = THERMAL_LUT[lutIdx + 3];
      }

      colorCtx.putImageData(dst, 0, 0);
    }

    function drawPitchAndHud(width, height) {
      // Fondo base radar térmico
      ctx.fillStyle = '#0B0D12';
      ctx.fillRect(0, 0, width, height);

      const padX = width * 0.07;
      const padY = height * 0.12;
      const pitchW = width - padX * 2;
      const pitchH = height - padY * 2;

      // Tono frío azulado cuando está inactiva / modo espera
      const coldFactor = 1 - heatIntensity;
      if (coldFactor > 0.02) {
        ctx.fillStyle = `rgba(30, 58, 138, ${0.14 * coldFactor})`;
        ctx.fillRect(padX, padY, pitchW, pitchH);
      }

      // Grilla de telemetría sutil
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
      ctx.lineWidth = 1;
      const cols = 10;
      const rows = 6;
      for (let c = 1; c < cols; c += 1) {
        const gx = Math.round(padX + (pitchW / cols) * c) + 0.5;
        ctx.beginPath();
        ctx.moveTo(gx, padY);
        ctx.lineTo(gx, padY + pitchH);
        ctx.stroke();
      }
      for (let r = 1; r < rows; r += 1) {
        const gy = Math.round(padY + (pitchH / rows) * r) + 0.5;
        ctx.beginPath();
        ctx.moveTo(padX, gy);
        ctx.lineTo(padX + pitchW, gy);
        ctx.stroke();
      }

      // Capa de mapa de calor suavizada
      if (heatIntensity > 0.005) {
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(colorCanvas, 0, 0, width, height);
        ctx.restore();
      }

      // Líneas reglamentarias de Baby Fútbol (1px rgba(255,255,255,0.18))
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = 1;

      // Perímetro cancha
      ctx.strokeRect(
        Math.round(padX) + 0.5,
        Math.round(padY) + 0.5,
        Math.round(pitchW),
        Math.round(pitchH)
      );

      // Línea de mediocampo
      const midX = Math.round(padX + pitchW / 2) + 0.5;
      const midY = padY + pitchH / 2;
      ctx.beginPath();
      ctx.moveTo(midX, padY);
      ctx.lineTo(midX, padY + pitchH);
      ctx.stroke();

      // Círculo central y punto de saque
      const circleR = pitchH * 0.18;
      ctx.beginPath();
      ctx.arc(midX, midY, circleR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.beginPath();
      ctx.arc(midX, midY, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Áreas de arco (Norte izquierda / Sur derecha)
      const areaW = pitchW * 0.15;
      const areaH = pitchH * 0.52;
      const areaTop = Math.round(midY - areaH / 2) + 0.5;

      // Área Norte
      ctx.strokeRect(Math.round(padX) + 0.5, areaTop, Math.round(areaW), Math.round(areaH));
      // Arco Norte (exterior sutil)
      const goalH = pitchH * 0.24;
      const goalTop = Math.round(midY - goalH / 2) + 0.5;
      ctx.strokeRect(Math.round(padX - 6) + 0.5, goalTop, 6, Math.round(goalH));

      // Área Sur
      ctx.strokeRect(
        Math.round(padX + pitchW - areaW) + 0.5,
        areaTop,
        Math.round(areaW),
        Math.round(areaH)
      );
      // Arco Sur
      ctx.strokeRect(Math.round(padX + pitchW) + 0.5, goalTop, 6, Math.round(goalH));

      // Arcos de esquina
      const cornerR = 8;
      ctx.beginPath();
      ctx.arc(padX, padY, cornerR, 0, Math.PI / 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(padX + pitchW, padY, cornerR, Math.PI / 2, Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(padX + pitchW, padY + pitchH, cornerR, Math.PI, Math.PI * 1.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(padX, padY + pitchH, cornerR, Math.PI * 1.5, Math.PI * 2);
      ctx.stroke();

      // Etiquetas de telemetría en esquinas
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(154, 163, 181, 0.72)';
      ctx.textBaseline = 'middle';

      ctx.textAlign = 'left';
      ctx.fillText('ZONA NORTE · SENSOR A1', padX, padY * 0.5);
      ctx.fillText('30m × 18m · BABY FÚTBOL', padX, height - padY * 0.48);

      ctx.textAlign = 'right';
      ctx.fillText('ZONA SUR · SENSOR A2', width - padX, padY * 0.5);
      ctx.fillText(
        heatIntensity > 0.05 ? 'MATRIZ IR · EN VIVO' : 'BASE 14.2°C · REPOSO',
        width - padX,
        height - padY * 0.48
      );

      // Estado central cuando está fría o enfriando
      if (heatIntensity < 0.05) {
        ctx.save();
        const badgeText = 'SIN ACTIVIDAD TÉRMICA · MODO ESPERA';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        const textWidth = ctx.measureText(badgeText).width;
        const boxW = textWidth + 24;
        const boxH = 24;
        const boxX = width / 2 - boxW / 2;
        const boxY = height / 2 - boxH / 2;

        ctx.fillStyle = 'rgba(11, 13, 18, 0.88)';
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#9AA3B5';
        ctx.textAlign = 'center';
        ctx.fillText(badgeText, width / 2, height / 2 + 0.5);
        ctx.restore();
      }
    }

    function pushTelemetry(nowMs) {
      if (nowMs - lastMetricsPush < 450 && heatIntensity > 0.05 && heatIntensity < 0.98) {
        return;
      }
      lastMetricsPush = nowMs;

      const isWarmingOrActive = isActiveRef.current;
      const sensorState = isWarmingOrActive
        ? 'ACTIVO'
        : heatIntensity > 0.02
          ? 'ENFRIANDO'
          : 'EN ESPERA';

      const surfaceTempC = Number((14.2 + heatIntensity * 10.2).toFixed(1));
      const hotZone = heatIntensity > 0.06 ? classifyHotZone(players) : '—';
      const occupancy = classifyOccupancy(players, heatIntensity);
      const activePlayers = heatIntensity > 0.06 ? players.length : 0;

      const snapshot = {
        sensorState,
        occupancy,
        hotZone,
        surfaceTempC,
        activePlayers,
        heatIntensity,
      };

      setMetrics(snapshot);
      if (typeof onTelemetryRef.current === 'function') {
        onTelemetryRef.current(snapshot);
      }
    }

    function drawFrame(dtMs, nowMs) {
      const target = isActiveRef.current ? 1 : 0;
      if (target > heatIntensity) {
        heatIntensity = Math.min(1, heatIntensity + dtMs / WARM_UP_MS);
      } else if (target < heatIntensity) {
        heatIntensity = Math.max(0, heatIntensity - dtMs / COOL_DOWN_MS);
      }

      if (heatIntensity > 0.005) {
        stepSimulation(Math.min(dtMs, 50) / 1000, nowMs / 1000);
      }

      renderHeatLayer();
      drawPitchAndHud(dims.width, dims.height);
      pushTelemetry(nowMs);
    }

    function loop(nowMs) {
      const dtMs = Math.max(0, nowMs - lastTimestamp);
      lastTimestamp = nowMs;

      drawFrame(dtMs, nowMs);

      const shouldContinue = isActiveRef.current || heatIntensity > 0.005;
      if (shouldContinue) {
        rafId = requestAnimationFrame(loop);
      } else {
        rafId = null;
      }
    }

    function ensureLoopRunning() {
      if (rafId !== null) return;
      lastTimestamp = performance.now();
      rafId = requestAnimationFrame(loop);
    }

    wakeLoopRef.current = ensureLoopRunning;

    // Inicia renderizado inicial o bucle
    lastTimestamp = performance.now();
    drawFrame(0, lastTimestamp);
    if (isActiveRef.current || heatIntensity > 0.005) {
      ensureLoopRunning();
    }

    return () => {
      wakeLoopRef.current = null;
      if (rafId !== null) cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
    };
  }, []);

  const statusTone =
    metrics.sensorState === 'ACTIVO'
      ? styles.toneActive
      : metrics.sensorState === 'ENFRIANDO'
        ? styles.toneCooling
        : styles.toneStandby;

  return (
    <div className={styles.visorShell}>
      <div className={styles.canvasColumn}>
        <div ref={containerRef} className={styles.canvasWrap}>
          <canvas
            ref={canvasRef}
            className={styles.canvas}
            aria-label="Visor térmico táctico de Baby Fútbol"
          />
        </div>

        <div className={styles.scaleBar}>
          <span>FRÍO · 14.2°C</span>
          <div className={styles.scaleGradient} aria-hidden="true" />
          <span>CALOR · 24.8°C</span>
        </div>
      </div>

      <aside className={styles.metricsPane} aria-label="Métricas del sensor térmico">
        <div className={styles.metricRow}>
          <span className={styles.metricKey}>ESTADO DEL SENSOR</span>
          <strong className={`${styles.metricBadge} ${statusTone}`}>{metrics.sensorState}</strong>
        </div>

        <div className={styles.metricRow}>
          <span className={styles.metricKey}>OCUPACIÓN</span>
          <strong className={styles.metricVal}>{metrics.occupancy}</strong>
        </div>

        <div className={styles.metricRow}>
          <span className={styles.metricKey}>ZONA MAYOR ACTIVIDAD</span>
          <strong className={styles.metricVal}>{metrics.hotZone}</strong>
        </div>

        <div className={styles.metricRow}>
          <span className={styles.metricKey}>TEMP. SUPERFICIE</span>
          <strong className={styles.metricVal}>{metrics.surfaceTempC.toFixed(1)} °C</strong>
        </div>

        <div className={styles.metricRow}>
          <span className={styles.metricKey}>FIRMAS DETECTADAS</span>
          <strong className={styles.metricVal}>
            {metrics.activePlayers > 0 ? `${metrics.activePlayers} jugadores` : '0 jugadores'}
          </strong>
        </div>

        <div className={styles.sourceIndicator}>
          <span>ORIGEN</span>
          <code>{telemetrySource === 'hardware' ? 'SENSOR FÍSICO' : 'SIMULACIÓN QR'}</code>
        </div>
      </aside>
    </div>
  );
}
