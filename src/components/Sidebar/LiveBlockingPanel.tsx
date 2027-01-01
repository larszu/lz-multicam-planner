import { useMemo, useState } from 'react';
import { beginGesture, endGesture } from '../../store/history';
import { useStore } from '../../store/useStore';
import { coveringShots, blockingAt, blockingTimes, assessBlocking, captureBlocking, type BlockingFrame, type BlockingReference } from '../../utils/liveBlocking';
import { useTranslation, format } from '../../i18n';

function FrameDiagram({ frame, label }: { frame: BlockingFrame | null; label: string }) {
  const x = frame?.headX ?? -1, y = frame?.headY ?? -1;
  return <figure className="min-w-0 flex-1">
    <svg viewBox="0 0 160 90" className="w-full rounded-bc-m border border-bc-border bg-bc-dark" role="img" aria-label={label}>
      <path d="M53 0V90M107 0V90M0 30H160M0 60H160" stroke="currentColor" opacity=".15" />
      {frame && frame.headVisible && <g stroke="currentColor" fill="none"><circle cx={x * 160} cy={y * 90 + 4} r="4"/><path d={`M${x * 160} ${y * 90 + 8}V${Math.min(90, (y + frame.height) * 90)}`}/></g>}
      {(!frame || !frame.headVisible) && <path d="M70 35L90 55M90 35L70 55" stroke="currentColor" opacity=".8" />}
    </svg>
    <figcaption className="text-[10px] text-bc-muted truncate">{label}</figcaption>
  </figure>;
}

/** Session-only rehearsal baseline. Only explicit review actions edit the plan. */
export default function LiveBlockingPanel() {
  const { t } = useTranslation();
  const cameras = useStore(s => s.cameras), persons = useStore(s => s.persons), stages = useStore(s => s.venue.stages);
  const customCameras = useStore(s => s.customCameras), customLenses = useStore(s => s.customLenses);
  const walls = useStore(s => s.walls), defaultWallHeightM = useStore(s => s.venue.defaultWallHeightM);
  const epoch = useStore(s => s.projectEpoch);
  const [subject, setSubject] = useState('');
  const [baseline, setBaseline] = useState<{ epoch: number; references: BlockingReference[] } | null>(null);
  const refs = baseline?.epoch === epoch ? baseline.references : null;
  const scene = useMemo(() => ({ cameras, persons, stages, walls, defaultWallHeightM, customCameras, customLenses }), [cameras, persons, stages, walls, defaultWallHeightM, customCameras, customLenses]);
  const [preview, setPreview] = useState<{ baseline: typeof baseline; t: number } | null>(null);
  const times = useMemo(() => refs ? blockingTimes(scene) : [], [refs, scene]);
  const time = preview && preview.baseline === baseline && times.includes(preview.t) ? preview.t : null;
  const results = useMemo(() => refs ? assessBlocking(refs, time === null ? scene : blockingAt(scene, time)) : [], [refs, scene, time]);
  const apply = (id?: string) => {
    if (time !== null) return;
    const state = useStore.getState();
    if (state.cameras !== cameras || state.persons !== persons || state.walls !== walls || state.venue.stages !== stages || state.projectEpoch !== epoch) return;
    beginGesture();
    try {
      for (const { reference, suggestion } of results) {
        if (!suggestion || (id && reference.cameraId !== id)) continue;
        const { pan, tilt, focalLength } = suggestion;
        state.updateCamera(reference.cameraId, { pan, tilt, focalLength, ...(suggestion.z !== undefined ? { z: suggestion.z } : {}) });
      }
    } finally { endGesture(); }
  };
  const issueText = (issue: string) => {
    switch (issue) {
      case 'obstructed': return t('blocking.obstructed', 'Sightline to head blocked');
      case 'missing-camera': return t('blocking.missingCamera', 'Camera removed');
      case 'missing-subject': return t('blocking.missingSubject', 'Subject removed');
      case 'unavailable-optics': return t('blocking.missingOptics', 'Optics unavailable');
      case 'out-of-frame': return t('blocking.out', 'Head outside the output frame');
      case 'composition': return t('blocking.composition', 'Head position changed');
      case 'size': return t('blocking.size', 'Shot scale changed');
      default: return issue;
    }
  };
  const options = persons.filter(p => ['person','person-guitar','sitting-person'].includes(p.objectType));
  const button = 'px-2 py-1 border border-bc-border rounded-bc-m text-bc-text hover:text-bc-text-bright disabled:opacity-40';
  return <details className="border-b border-bc-border/60 px-3 py-2 text-xs" data-live-blocking>
    <summary className="cursor-pointer font-semibold text-bc-text">{t('blocking.title', 'Live blocking / composition')}{refs && ` · ${results.filter(r => r.issues.length).length}/${refs.length}`}</summary>
    <p className="py-2 text-bc-muted">{t('blocking.intro', 'Capture the current framing, then move people or cameras in the plan. Assigned coverage/aim subjects take priority over the chosen fallback. Only shots with a visible head are recorded.')}</p>
    <label className="block text-bc-muted">{t('blocking.subject', 'Fallback subject')}
      <select value={options.some(p => p.id === subject) ? subject : ''} onChange={e => setSubject(e.target.value)} className="w-full border border-bc-border bg-bc-panel-raised px-2 py-1 text-bc-text-bright">
        <option value="">{t('blocking.assignedOnly', 'Assigned subjects only')}</option>
        {options.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
      </select>
    </label>
    <div className="flex gap-2 my-2"><button className={`${button} flex-1`} disabled={!cameras.length || !persons.length} onClick={() => setBaseline({ epoch, references: captureBlocking(scene, options.some(p => p.id === subject) ? subject : '') })}>{t('blocking.capture', 'Capture reference')}</button>
      <button className={button} disabled={!refs} onClick={() => setBaseline(null)}>{t('blocking.reset', 'Clear')}</button></div>
    {refs && !refs.length && <p className="text-bc-muted">{t('blocking.empty', 'No visible assigned head. Choose a subject and frame it first.')}</p>}
    {times.length > 0 && <label className="block my-2">{t('blocking.path', 'Walking path preview (read only)')}
      <select className="w-full bg-bc-panel-raised text-bc-text" value={time ?? ''} onChange={e => setPreview(e.target.value === '' ? null : { baseline, t: Number(e.target.value) })}>
        <option value="">{t('blocking.plan', 'Current plan')}</option>
        {times.map(t => <option key={t} value={t}>{t} s</option>)}
      </select>
    </label>}
    {results.map(r => <div key={r.reference.cameraId} className="border-t border-bc-border py-2 space-y-1">
      <div className="flex justify-between gap-1"><span className="font-semibold">{cameras.find(c => c.id === r.reference.cameraId)?.label ?? r.reference.cameraLabel}</span><span className={r.issues.length ? 'text-bc-yellow-text' : 'text-bc-muted'}>{r.issues.length ? r.issues.map(issueText).join(' · ') : t('blocking.ok', 'Within reference tolerance')}</span></div>
      <div className="text-bc-muted">{persons.find(p => p.id === r.reference.subjectId)?.label ?? t('blocking.missingSubject', 'Subject removed')}</div>
      <div className="flex gap-2"><FrameDiagram frame={r.reference.frame} label={t('blocking.before', 'Reference')} /><FrameDiagram frame={r.current} label={t('blocking.now', 'Current')} />{r.suggestion && <FrameDiagram frame={r.suggestion.frame} label={t('blocking.proposal', 'Optical proposal')} />}</div>
      {r.issues.length > 0 && (r.fixed ? <p>{t('blocking.fixed', 'Fixed camera: no adjustment suggested.')}</p> : r.suggestion ? <p>{format(t('blocking.values', 'Pan {pan}° · Tilt {tilt}° · {focal} mm'), { pan: r.suggestion.pan.toFixed(1), tilt: r.suggestion.tilt.toFixed(1), focal: r.suggestion.focalLength.toFixed(1) })}</p> : <p>{t('blocking.noSolution', 'No matching optical proposal at this position. Review manually.')}</p>)}
      {(!r.current?.headVisible || r.issues.includes('obstructed')) && <p className="text-bc-muted">
        {t('blocking.coverage', 'Other reference cameras with a clear view')} · {coveringShots(results, r).map(ref => cameras.find(c => c.id === ref.cameraId)?.label ?? ref.cameraLabel).join(', ') || t('blocking.none', 'None')}
      </p>}
      {r.suggestion?.z !== undefined && <p>{t('blocking.raise', 'Raise camera to clear obstruction')} · {r.suggestion.z.toFixed(3)} m</p>}
      {time === null && r.suggestion && <button className={button} onClick={() => apply(r.reference.cameraId)}>{t('blocking.apply', 'Apply to plan')}</button>}
    </div>)}
    {time === null && results.some(r => r.suggestion) && <button className={button} onClick={() => apply()}>{t('blocking.all', 'Apply all proposals to plan')}</button>}
    <p className="text-[10px] text-bc-dim">{t('blocking.limit', 'Session reference only. Check motor limits manually. Applying changes the plan and disables aim following for adjusted cameras. Undo in one step.')}</p>
  </details>;
}
