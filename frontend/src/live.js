import { useEffect, useRef } from 'react';
import { token } from './api.js';

export function useConnection(user) {
  useEffect(() => {
    if (!user || user.mustChangePassword) return;
    let stopped = false, socket, retry, connected = false, failures = 0;
    const emit = detail => window.dispatchEvent(new CustomEvent('clinic:update', { detail }));
    function connect() {
      if (stopped || !token()) return;
      const url = new URL('/api/live', location.href);
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(url);
      socket.onopen = () => socket.send(token());
      socket.onmessage = ({ data }) => {
        if (data === 'ready') {
          connected = true;
          if (failures) emit('refresh');
          failures = 0;
        } else emit(data);
      };
      socket.onclose = () => {
        connected = false;
        if (!stopped) retry = setTimeout(connect, Math.min(30000, 1000 * 2 ** failures++));
      };
    }
    const start = setTimeout(connect, 0);
    const timer = setInterval(() => { if (!connected) emit('refresh'); }, 30000);
    return () => {
      stopped = true;
      clearTimeout(start);
      clearTimeout(retry);
      clearInterval(timer);
      socket?.close();
    };
  }, [user?.userId, user?.id, user?.mustChangePassword, Boolean(user)]);
}

export function useLive(callback, slots = false, bell = false) {
  useUpdates(callback, slots, bell, false);
}

export function useAuditUpdates(callback) {
  useUpdates(callback, false, false, true);
}

function useUpdates(callback, slots, bell, audit) {
  const ref = useRef(callback);
  useEffect(() => { ref.current = callback; });
  useEffect(() => {
    const listener = event => {
      if (event.detail === 'audit' && !audit) return;
      if (event.detail === 'bell' && !bell) return;
      if (slots || event.detail !== 'slots') ref.current();
    };
    window.addEventListener('clinic:update', listener);
    return () => window.removeEventListener('clinic:update', listener);
  }, [slots, bell, audit]);
}
