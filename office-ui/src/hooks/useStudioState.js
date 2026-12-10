import { useCallback, useEffect, useRef, useState } from 'react';
import { createFallbackState } from '../studioData.js';

export function useStudioState() {
  const [officeState, setOfficeState] = useState(() => createFallbackState());
  const [connection, setConnection] = useState('connecting'); // connecting | live | offline
  const retryRef = useRef(null);
  const wsRef = useRef(null);

  const fetchSnapshot = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setOfficeState(data);
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    let closed = false;
    let attempt = 0;

    fetchSnapshot();

    function connect() {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws/state`;
      try {
        const ws = new WebSocket(url);
        wsRef.current = ws;

        ws.onopen = () => {
          attempt = 0;
          setConnection('live');
        };

        ws.onmessage = (ev) => {
          try {
            const payload = JSON.parse(ev.data);
            setOfficeState(payload);
            setConnection('live');
          } catch {
            // ignore malformed frame
          }
        };

        ws.onclose = () => {
          if (closed) return;
          setConnection('offline');
          const delay = Math.min(8000, 1000 * Math.pow(1.6, attempt++));
          retryRef.current = window.setTimeout(connect, delay);
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch {
        setConnection('offline');
      }
    }

    connect();

    return () => {
      closed = true;
      if (retryRef.current) window.clearTimeout(retryRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [fetchSnapshot]);

  const triggerScenario = useCallback(async (scenario) => {
    try {
      const res = await fetch(`/api/demo/${scenario}`, { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        setOfficeState(data);
        return;
      }
    } catch {
      // Offline local preview fallback
    }
    setOfficeState((prev) => applyLocalDemo(prev, scenario));
  }, []);

  const setAgentStatus = useCallback(async (agentId, payload) => {
    try {
      const res = await fetch(`/api/agents/${agentId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        setOfficeState(data);
        return;
      }
    } catch {
      // Offline local preview fallback
    }
    setOfficeState((prev) => {
      const next = structuredClone(prev);
      const a = next.agents[agentId];
      if (!a) return prev;
      a.status = payload.status;
      a.task_summary = payload.task_summary;
      a.progress_pct =
        payload.status === 'DONE'
          ? 100
          : payload.status === 'IDLE'
          ? null
          : payload.progress_pct ?? 50;
      a.last_error = payload.status === 'ERROR' ? payload.error || payload.task_summary : null;
      a.updated_at = new Date().toISOString();
      next.low_power_mode = next.agents.devon.status === 'WORKING';
      next.seq += 1;
      return next;
    });
  }, []);

  return { officeState, connection, triggerScenario, setAgentStatus, refresh: fetchSnapshot };
}

function applyLocalDemo(prev, scenario) {
  const next = createFallbackState();
  next.seq = (prev?.seq || 0) + 1;
  const now = new Date().toISOString();
  if (scenario === 'production') {
    next.agents.elena = {
      ...next.agents.elena,
      status: 'DONE',
      progress_pct: 100,
      task_summary: 'Extracted 4 hook templates from watchlist',
      output_files: ['memory/hook_library.json'],
      updated_at: now,
    };
    next.agents.marcus = {
      ...next.agents.marcus,
      status: 'WORKING',
      progress_pct: 72,
      task_summary: 'Cutting 0.5s sensory payoff hook',
      current_project: '2026-12-10_garlic_chicken',
      output_files: ['workspace/2026-12-10_garlic_chicken/edl.json'],
      updated_at: now,
    };
    next.agents.chloe = {
      ...next.agents.chloe,
      status: 'WORKING',
      progress_pct: 44,
      task_summary: 'Ranking appetite-appeal cover frames',
      current_project: '2026-12-10_garlic_chicken',
      updated_at: now,
    };
  } else if (scenario === 'rendering') {
    next.agents.marcus = {
      ...next.agents.marcus,
      status: 'DONE',
      progress_pct: 100,
      task_summary: 'Approved EDL: honey_garlic_chicken (31s)',
      updated_at: now,
    };
    next.agents.devon = {
      ...next.agents.devon,
      status: 'WORKING',
      progress_pct: 65,
      task_summary: 'Encoding 1080x1920 H.264 + .ass captions',
      current_project: '2026-12-10_garlic_chicken',
      output_files: ['output/2026-12-10_garlic_chicken/final_reel.mp4'],
      updated_at: now,
    };
    next.low_power_mode = true;
  } else if (scenario === 'celebrate') {
    for (const key of Object.keys(next.agents)) {
      next.agents[key].status = 'DONE';
      next.agents[key].progress_pct = 100;
      next.agents[key].task_summary = 'Reel published — QA PASSED';
    }
  } else if (scenario === 'alert') {
    next.agents.maya = {
      ...next.agents.maya,
      status: 'ERROR',
      progress_pct: null,
      task_summary: 'QA Gate failed: silent audio track detected',
      last_error: 'Pre-Flight QA aborted: final_reel.mp4 audio RMS below -60 dB threshold',
      output_files: ['output/2026-12-10_garlic_chicken/qa_error.log'],
      updated_at: now,
    };
  }
  return next;
}
