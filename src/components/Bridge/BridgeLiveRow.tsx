import { useTranslation, format } from '../../i18n';
import type { VenueCamera } from '../../types';
import { useStore } from '../../store/useStore';
import { optikOf, useBridgeLive } from '../../store/bridgeLive';
import { useEffect, useState } from 'react';
import { applyUpdates, bridgeNumberFor, focalFromLive, isFresh } from '../../utils/bridgeLive';

/** Live-Kennzeichen, „Apply" und Bridge-Nummer einer Planer-Kamera. */
const enabledNow = () => useBridgeLive.getState().enabled;

export default function BridgeLiveRow({ cam, expanded }: { cam: VenueCamera; expanded: boolean }) {
  const { t } = useTranslation();
  const cameras = useStore((s) => s.cameras);
  const updateCamera = useStore((s) => s.updateCamera);
  const index = cameras.findIndex((c) => c.id === cam.id);
  const nummer = bridgeNumberFor(cam, index);
  const enabled = useBridgeLive((s) => s.enabled);
  const live = useBridgeLive((s) => (s.status === 'connected' ? s.live[nummer] : undefined));
  const tally = useBridgeLive((s) => (s.status === 'connected' ? s.tally[nummer] : undefined));
  const onBridge = useBridgeLive((s) => s.status === 'connected' && s.connectedCameras.includes(nummer));
  // Live or not is a matter of time: re-read once a second while there is something to judge.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabledNow()) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const fresh = isFresh(live, now);
  const focal = live ? focalFromLive(live, optikOf(cam)) : undefined;
  const amPult = useBridgeLive((s) => s.status === 'connected' && s.surfaceCameraNumber === nummer);
  if (!enabled) return null;

  return (
    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]" style={{ paddingLeft: '4px' }}>
      {tally && (
        <span className={`px-1 text-[10px] font-bold ${tally === 'program' ? 'bg-bc-red/20 text-bc-red-text' : 'bg-bc-green/20 text-bc-green-text'}`}>
          {tally === 'program' ? t('bridge.pgm', 'PGM') : t('bridge.pvw', 'PVW')}
        </span>
      )}
      {live && fresh && (
        <span className="text-[10px] font-semibold uppercase tracking-wider text-bc-red-text" role="status">
          ● {t('bridge.live', 'Live')}
        </span>
      )}
      {live && !fresh && (
        <span className="text-bc-muted" role="status" title={t('bridge.stale.title', 'The camera has not reported for a few seconds; this is its last state.')}>
          {format(t('bridge.stale', 'Last live {s} s ago'), { s: String(Math.round((now - (live.at ?? now)) / 1000)) })}
        </span>
      )}
      {!live && onBridge && (
        <span className="text-bc-muted" title={t('bridge.noData.title', 'This camera reports no position; the plan is shown.')}>{t('bridge.noData', 'No live data')}</span>
      )}
      {live && (
        <span className="tabular-nums text-bc-muted">
          {format(t('bridge.values', 'Pan {pan}° · tilt {tilt}°'), { pan: live.pose.pan.toFixed(1), tilt: live.pose.tilt.toFixed(1) })}
          {focal !== undefined ? ` · ${focal.toFixed(0)} mm` : ''}
        </span>
      )}
      {amPult && <span className="text-bc-accent">{t('bridge.onPanel', 'On panel')}</span>}
      {live && (
        <button
          type="button"
          className="bc-btn-soft text-xs"
          style={{ padding: '2px 8px' }}
          onClick={() => updateCamera(cam.id, applyUpdates(cam, live, optikOf(cam)))}
          title={t('bridge.apply.title', 'Write the live pan, tilt and focal length into the plan')}
        >
          {t('bridge.apply', 'Apply')}
        </button>
      )}
      {expanded && (
        <label className="ml-auto flex items-center gap-1 text-bc-muted">
          {t('bridge.number', 'Bridge camera')}
          <input
            type="number"
            min={1}
            className="w-14 border border-bc-border bg-bc-panel-raised text-bc-text-bright"
            style={{ padding: '2px 4px' }}
            value={cam.bridgeCameraNumber ?? ''}
            placeholder={String(nummer)}
            aria-label={format(t('bridge.number.aria', 'Bridge camera number for {name}'), { name: cam.label })}
            onChange={(e) => {
              const n = parseInt(e.target.value, 10);
              updateCamera(cam.id, { bridgeCameraNumber: n > 0 ? n : undefined });
            }}
          />
        </label>
      )}
    </div>
  );
}
