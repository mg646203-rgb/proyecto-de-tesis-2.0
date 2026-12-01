import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  TIME_SLOTS,
  bookingsApi,
  formatNowTime,
  getTodayIsoDate,
  incidentsApi,
  iotSensorsApi,
  pricingApi,
  venuesApi,
} from '../services/api';
import {
  getHardwareSensorSnapshot,
  setNetworkMode,
  setPresenceSensorState,
  setTelemetrySource,
  subscribeIoTSensor,
  syncLocalQrCache,
} from '../services/iotService';
import { useAuth } from './AuthContext';

const ReservasContext = createContext(null);

export function ReservasProvider({ children }) {
  const { user } = useAuth();

  const [venues, setVenues] = useState(() => venuesApi.getVenuesSync());
  const [priceRulesMap, setPriceRulesMap] = useState(() => pricingApi.getAllRules());
  const [preselectedTarget, setPreselectedTarget] = useState(() => ({
    venueId: venues[0]?.id || '',
    courtId: venues[0]?.courts[0]?.id || '',
  }));
  const [allBookings, setAllBookings] = useState(() => bookingsApi.getStoredBookings());
  const [activeBookingId, setActiveBookingId] = useState(() => bookingsApi.getActiveBookingId());
  const [iotStatesMap, setIotStatesMap] = useState(() => iotSensorsApi.getAllStates());
  const [hardwareSnapshot, setHardwareSnapshot] = useState(() => getHardwareSensorSnapshot());
  const [incidents, setIncidents] = useState(() => incidentsApi.getAll());

  const courts = useMemo(() => {
    return venues.flatMap((venue) =>
      venue.courts.map((court) => {
        const rule = priceRulesMap[court.id] || pricingApi.getRuleForCourt(court);
        return {
          ...court,
          valleyPriceClp: rule.precioBaseValle,
          peakPriceClp: rule.precioBasePico,
          venueId: venue.id,
          venueName: venue.name,
          isPilot: Boolean(venue.isPilot),
          comuna: venue.comuna,
          sector: venue.sector,
          address: venue.address,
          phone: venue.phone,
          lat: venue.lat,
          lng: venue.lng,
          amenities: venue.amenities,
        };
      })
    );
  }, [venues, priceRulesMap]);

  const userBookings = useMemo(() => {
    if (!user) return [];
    if (user.role === 'owner' || user.role === 'staff') {
      return allBookings;
    }
    return allBookings.filter((b) => b.userId === user.id);
  }, [allBookings, user]);

  const activeBooking = useMemo(() => {
    const confirmed = userBookings.filter((b) => b.status !== 'cancelled');
    if (!confirmed.length) return null;
    const match = confirmed.find((b) => b.id === activeBookingId);
    return match || confirmed[0];
  }, [userBookings, activeBookingId]);

  const activeBookingRef = useRef(activeBooking);
  useEffect(() => {
    activeBookingRef.current = activeBooking;
  }, [activeBooking]);

  const prevHardwareRef = useRef(hardwareSnapshot);

  useEffect(() => {
    const unsubscribe = subscribeIoTSensor((nextSnap) => {
      const prevSnap = prevHardwareRef.current;
      prevHardwareRef.current = nextSnap;
      setHardwareSnapshot(nextSnap);

      const currentBooking = activeBookingRef.current;
      if (!currentBooking) return;

      const sourceChanged = prevSnap.telemetrySource !== nextSnap.telemetrySource;
      const presenceChanged = prevSnap.physicalPresenceActive !== nextSnap.physicalPresenceActive;
      const networkChanged = prevSnap.networkMode !== nextSnap.networkMode;

      if (!sourceChanged && !presenceChanged && !networkChanged) return;

      const now = formatNowTime();
      let newEntry = null;

      if (networkChanged) {
        newEntry = {
          id: `evt_net_${Date.now()}`,
          time: now,
          tag: 'MQTT',
          message: nextSnap.lastSignalOrigin,
          tone: nextSnap.networkMode === 'offline' ? 'amber' : 'lime',
        };
      } else if (presenceChanged) {
        newEntry = {
          id: `evt_hw_${Date.now()}`,
          time: now,
          tag: 'PIR',
          message: nextSnap.physicalPresenceActive
            ? `${nextSnap.lastSignalOrigin}: presencia física detectada en cancha (QoS 0).`
            : `${nextSnap.lastSignalOrigin}: sin movimiento en perímetro.`,
          tone: nextSnap.physicalPresenceActive ? 'lime' : 'info',
        };
      } else if (sourceChanged) {
        newEntry = {
          id: `evt_src_${Date.now()}`,
          time: now,
          tag: 'ESP32',
          message:
            nextSnap.telemetrySource === 'hardware'
              ? 'Fuente cambiada a Señal Sensor Físico (ESP32 + 2x PIR).'
              : 'Fuente cambiada a Simulación Automática (QR + MQTT).',
          tone: 'info',
        };
      }

      if (newEntry) {
        setIotStatesMap((prevMap) => {
          const base =
            prevMap[currentBooking.id] || iotSensorsApi.getDefaultState(currentBooking);
          const updated = {
            ...base,
            eventLog: [newEntry, ...base.eventLog].slice(0, 25),
          };
          iotSensorsApi.saveState(currentBooking.id, updated);
          return { ...prevMap, [currentBooking.id]: updated };
        });
      }
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (activeBooking && !iotStatesMap[activeBooking.id]) {
      const initial = iotSensorsApi.getDefaultState(activeBooking);
      iotSensorsApi.saveState(activeBooking.id, initial);
      setIotStatesMap((prev) => ({ ...prev, [activeBooking.id]: initial }));
    }
  }, [activeBooking, iotStatesMap]);

  const activeIotState = useMemo(() => {
    if (!activeBooking) return null;
    return iotStatesMap[activeBooking.id] || iotSensorsApi.getDefaultState(activeBooking);
  }, [activeBooking, iotStatesMap]);

  const getOccupiedSlotsFor = useCallback(
    (courtId, date) => bookingsApi.getOccupiedSlots(courtId, date),
    [allBookings]
  );

  const selectCourtForBooking = useCallback((venueId, courtId) => {
    setPreselectedTarget({ venueId, courtId });
  }, []);

  const selectActiveBooking = useCallback((bookingId) => {
    bookingsApi.setActiveBookingId(bookingId);
    setActiveBookingId(bookingId);
  }, []);

  const holdSlotForCheckout = useCallback(
    ({ venueId, courtId, date, slot }) => {
      if (!user) throw new Error('Debes iniciar sesión para bloquear un horario.');
      const venue = venues.find((v) => v.id === venueId);
      const court = venue?.courts.find((c) => c.id === courtId);
      if (!venue || !court) throw new Error('Recinto o cancha inválidos.');
      return bookingsApi.holdSlot({ user, venue, court, date, slot });
    },
    [user, venues]
  );

  const releaseSlotHold = useCallback((holdId) => {
    if (holdId) bookingsApi.releaseHold(holdId);
  }, []);

  const confirmPaymentBooking = useCallback(
    ({ hold, venueId, courtId, date, slot, gateway, outcome }) => {
      if (!user) throw new Error('Debes iniciar sesión para pagar una reserva.');
      const venue = venues.find((v) => v.id === venueId);
      const court = venue?.courts.find((c) => c.id === courtId);
      if (!venue || !court) throw new Error('Recinto o cancha inválidos.');

      const result = bookingsApi.processPaymentAndConfirm({
        hold,
        user,
        venue,
        court,
        date,
        slot,
        gateway,
        outcome,
      });

      const initialIot = iotSensorsApi.getDefaultState(result.booking);
      iotSensorsApi.saveState(result.booking.id, initialIot);

      setAllBookings(bookingsApi.getStoredBookings());
      setActiveBookingId(result.booking.id);
      setIotStatesMap((prev) => ({ ...prev, [result.booking.id]: initialIot }));

      return result;
    },
    [user, venues]
  );

  const createReservation = useCallback(
    ({ venueId, courtId, date, slot }) => {
      if (!user) {
        throw new Error('Debes iniciar sesión para confirmar una reserva.');
      }
      const venue = venues.find((v) => v.id === venueId);
      if (!venue) {
        throw new Error('El recinto seleccionado no existe.');
      }
      const court = venue.courts.find((c) => c.id === courtId);
      if (!court) {
        throw new Error('La cancha seleccionada no pertenece al recinto.');
      }

      const booking = bookingsApi.createBooking({ user, venue, court, date, slot });
      const initialIot = iotSensorsApi.getDefaultState(booking);
      iotSensorsApi.saveState(booking.id, initialIot);

      setAllBookings(bookingsApi.getStoredBookings());
      setActiveBookingId(booking.id);
      setIotStatesMap((prev) => ({ ...prev, [booking.id]: initialIot }));

      return booking;
    },
    [user, venues]
  );

  const cancelReservation = useCallback(
    (bookingId) => {
      if (!user) throw new Error('Sesión requerida.');
      const cancelled = bookingsApi.cancelBooking(
        bookingId,
        user.role === 'player' ? user.id : null
      );
      setAllBookings(bookingsApi.getStoredBookings());
      return cancelled;
    },
    [user]
  );

  const createDemoReservation = useCallback(() => {
    if (!user) return null;
    const today = getTodayIsoDate();
    const demoVenue = venues[0];
    const demoCourt =
      demoVenue.courts.find((c) => c.status === 'Disponible') || demoVenue.courts[0];
    const occupied = bookingsApi.getOccupiedSlots(demoCourt.id, today);
    const firstFreeSlot =
      TIME_SLOTS.find((slot) => !occupied.includes(slot.id)) || TIME_SLOTS[0];

    return createReservation({
      venueId: demoVenue.id,
      courtId: demoCourt.id,
      date: today,
      slot: firstFreeSlot,
    });
  }, [user, venues, createReservation]);

  const simulateQrScanEntry = useCallback(() => {
    if (!activeBooking) return;

    const current = iotStatesMap[activeBooking.id] || iotSensorsApi.getDefaultState(activeBooking);
    if (current.accessStatus === 'active') return;

    const t0 = performance.now();
    const now = formatNowTime();
    const maxPowerKw = current.lighting?.maxPowerKw || activeBooking.lightingPowerKw || 0.5;
    const detectedPlayers = 10;
    const isOfflineBackup = hardwareSnapshot.networkMode === 'offline';
    const accessLatencyMs = Math.max(180, Math.round(performance.now() - t0) + 340);
    const lightLatencyMs = Math.max(120, Math.round(performance.now() - t0) + 210);

    const newEvents = [
      {
        id: `evt_therm_${Date.now()}_3`,
        time: now,
        tag: 'PIR',
        message: `Sensores PIR + Visor térmico activos: ${detectedPlayers} jugadores detectados en cancha.`,
        tone: 'lime',
      },
      {
        id: `evt_led_${Date.now()}_2`,
        time: now,
        tag: 'RELÉ',
        message: `Relé / Contactor 25 A activado en ${activeBooking.courtName}: luminarias al 100% (${maxPowerKw.toFixed(1)} kW) en ${lightLatencyMs} ms (KP-05 < 2s).`,
        tone: 'amber',
      },
      {
        id: `evt_qr_${Date.now()}_1`,
        time: now,
        tag: isOfflineBackup ? 'LOCAL' : 'MQTT',
        message: isOfflineBackup
          ? `Pase ${activeBooking.bookingCode} validado en lista local ESP32 (${accessLatencyMs} ms · KP-03 < 3s). Servomotor / Cerradura 12V abierta.`
          : `Pase ${activeBooking.bookingCode} validado vía MQTT TLS (:8883, QoS 1) en ${accessLatencyMs} ms (KP-03 < 3s). Servomotor / Cerradura 12V abierta.`,
        tone: 'lime',
      },
    ];

    const updated = {
      ...current,
      accessStatus: 'active',
      lastAccessLatencyMs: accessLatencyMs,
      lastLightLatencyMs: lightLatencyMs,
      lighting: {
        on: true,
        intensity: 100,
        powerKw: maxPowerKw,
        maxPowerKw,
      },
      thermalSensor: {
        presenceDetected: true,
        playerCount: detectedPlayers,
        ambientTempC: 16.4,
        turfTempC: 23.6,
        statusLabel: 'Presencia detectada en cancha (PIR)',
      },
      eventLog: [...newEvents, ...current.eventLog].slice(0, 25),
    };

    iotSensorsApi.saveState(activeBooking.id, updated);
    setIotStatesMap((prev) => ({ ...prev, [activeBooking.id]: updated }));
  }, [activeBooking, iotStatesMap, hardwareSnapshot.networkMode]);

  // CP-03: Probar rechazo de QR vencido o de otro horario en el lector serial del ESP32
  const simulateInvalidQrScan = useCallback(() => {
    if (!activeBooking) return;
    const current = iotStatesMap[activeBooking.id] || iotSensorsApi.getDefaultState(activeBooking);
    const now = formatNowTime();
    const rejectEvent = {
      id: `evt_qr_rej_${Date.now()}`,
      time: now,
      tag: 'DENEGADO',
      message: `CP-03: Código QR vencido o fuera de bloque rechazado por ${activeBooking.deviceId || 'ESP32'}. Cerradura permanece bloqueada.`,
      tone: 'danger',
    };
    const updated = {
      ...current,
      eventLog: [rejectEvent, ...current.eventLog].slice(0, 25),
    };
    iotSensorsApi.saveState(activeBooking.id, updated);
    setIotStatesMap((prev) => ({ ...prev, [activeBooking.id]: updated }));
  }, [activeBooking, iotStatesMap]);

  const simulateShiftEnd = useCallback(() => {
    if (!activeBooking) return;

    const current = iotStatesMap[activeBooking.id] || iotSensorsApi.getDefaultState(activeBooking);
    if (current.accessStatus !== 'active') return;

    const now = formatNowTime();
    const maxPowerKw = current.lighting?.maxPowerKw || activeBooking.lightingPowerKw || 4.8;

    const newEvents = [
      {
        id: `evt_end_therm_${Date.now()}_3`,
        time: now,
        tag: 'PIR',
        message: 'Disipación térmica iniciada: enfriamiento gradual de cancha a 14.2°C.',
        tone: 'info',
      },
      {
        id: `evt_end_led_${Date.now()}_2`,
        time: now,
        tag: 'RELÉ',
        message: 'Contactor 25 A desenergizado: apagado automático de focos LED (0.0 kW).',
        tone: 'info',
      },
      {
        id: `evt_end_acc_${Date.now()}_1`,
        time: now,
        tag: 'ACCESO',
        message: `Fin de turno ${activeBooking.slotLabel} registrado. Cerradura 12V bloqueada.`,
        tone: 'danger',
      },
    ];

    const updated = {
      ...current,
      accessStatus: 'ended',
      lighting: {
        on: false,
        intensity: 0,
        powerKw: 0,
        maxPowerKw,
      },
      thermalSensor: {
        presenceDetected: false,
        playerCount: 0,
        ambientTempC: 15.1,
        turfTempC: 14.2,
        statusLabel: 'Sin presencia PIR',
      },
      eventLog: [...newEvents, ...current.eventLog].slice(0, 25),
    };

    iotSensorsApi.saveState(activeBooking.id, updated);
    setIotStatesMap((prev) => ({ ...prev, [activeBooking.id]: updated }));
  }, [activeBooking, iotStatesMap]);

  const changeTelemetrySource = useCallback((source) => {
    setTelemetrySource(source);
  }, []);

  const changeNetworkMode = useCallback((mode) => {
    setNetworkMode(mode);
  }, []);

  const refreshLocalQrSync = useCallback(() => {
    syncLocalQrCache();
  }, []);

  const triggerPhysicalPresence = useCallback((isActive) => {
    setPresenceSensorState(isActive, 'ESP32 DevKit GPIO34 (2x PIR)');
  }, []);

  const savePriceRule = useCallback((ruleInput) => {
    const saved = pricingApi.validateAndSaveRule(ruleInput);
    setPriceRulesMap(pricingApi.getAllRules());
    return saved;
  }, []);

  const addCustomCourt = useCallback((courtInput) => {
    const created = venuesApi.addCustomCourt(courtInput);
    setVenues(venuesApi.getVenuesSync());
    setPriceRulesMap(pricingApi.getAllRules());
    return created;
  }, []);

  const reportIncident = useCallback(
    (payload) => {
      const created = incidentsApi.create({
        ...payload,
        reportedBy: user?.fullName || 'Funcionario',
      });
      setIncidents(incidentsApi.getAll());
      return created;
    },
    [user?.fullName]
  );

  const resolveIncident = useCallback((incidentId) => {
    const next = incidentsApi.resolve(incidentId);
    setIncidents(next);
  }, []);

  const value = useMemo(
    () => ({
      venues,
      courts,
      allBookings,
      priceRulesMap,
      preselectedTarget,
      userBookings,
      activeBooking,
      activeIotState,
      hardwareSnapshot,
      incidents,
      getOccupiedSlotsFor,
      selectCourtForBooking,
      selectActiveBooking,
      holdSlotForCheckout,
      releaseSlotHold,
      confirmPaymentBooking,
      createReservation,
      cancelReservation,
      createDemoReservation,
      simulateQrScanEntry,
      simulateInvalidQrScan,
      simulateShiftEnd,
      changeTelemetrySource,
      changeNetworkMode,
      refreshLocalQrSync,
      triggerPhysicalPresence,
      savePriceRule,
      addCustomCourt,
      reportIncident,
      resolveIncident,
    }),
    [
      venues,
      courts,
      allBookings,
      priceRulesMap,
      preselectedTarget,
      userBookings,
      activeBooking,
      activeIotState,
      hardwareSnapshot,
      incidents,
      getOccupiedSlotsFor,
      selectCourtForBooking,
      selectActiveBooking,
      holdSlotForCheckout,
      releaseSlotHold,
      confirmPaymentBooking,
      createReservation,
      cancelReservation,
      createDemoReservation,
      simulateQrScanEntry,
      simulateInvalidQrScan,
      simulateShiftEnd,
      changeTelemetrySource,
      changeNetworkMode,
      refreshLocalQrSync,
      triggerPhysicalPresence,
      savePriceRule,
      addCustomCourt,
      reportIncident,
      resolveIncident,
    ]
  );

  return <ReservasContext.Provider value={value}>{children}</ReservasContext.Provider>;
}

export function useReservas() {
  const context = useContext(ReservasContext);
  if (!context) {
    throw new Error('useReservas debe utilizarse dentro de un ReservasProvider.');
  }
  return context;
}
