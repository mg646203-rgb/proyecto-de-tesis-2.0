import { useEffect, useRef } from 'react';
import { openLiveStream } from '../services/api';

// Se suscribe a los eventos en vivo de la API (SSE) mientras el componente está montado.
export function useLiveStream(handlers) {
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    const types = ['dispositivo', 'acceso', 'comando', 'reserva'];
    const proxy = Object.fromEntries(types.map((t) => [t, (data) => ref.current[t]?.(data)]));
    return openLiveStream(proxy);
  }, []);
}
