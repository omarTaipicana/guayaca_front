import { createUuid } from '../../services/uuid.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import DocumentInput from '../common/DocumentInput.jsx';
import { api } from '../../services/api.js';
import { date, money } from '../../services/format.js';
import './styles/ManualTrip.css';

const active = status => ['creado', 'en_curso'].includes(status);
const times = [
  ['arrived_at', 'Llegada'],
  ['received_at', 'Recepción de la carga (opcional)'],
  ['departed_at', 'Salida definitiva'],
];
const odometers = [
  ['arrival_odometer', 'Kilometraje de llegada (km, opcional)'],
  ['departure_odometer', 'Kilometraje de salida (opcional)'],
];

export function GpsReading({ observedAt, compact = false, showActivity = false, loading = false }) {
  const staleAfter = observedAt ? +new Date(observedAt) + 10 * 60 * 1000 : null;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const current = Date.now();
    setNow(current);
    if (staleAfter == null || current > staleAfter) return;
    const timer = setTimeout(() => setNow(Date.now()), staleAfter - current + 1);
    return () => clearTimeout(timer);
  }, [staleAfter]);
  const stale = staleAfter != null && now > staleAfter;
  const display = observedAt && new Date(observedAt).toLocaleString('es-EC', {
    timeZone: 'America/Guayaquil', dateStyle: 'short', timeStyle: 'medium',
  });
  if (showActivity) {
    return <div className="manual-trip-gps" role="status">
      <strong className={display && !stale ? 'manual-trip-active' : 'manual-trip-pending'}>
        {loading ? 'Consultando GPS…' : !display ? 'Sin señal GPS registrada' : stale ? 'Conductor sin GPS reciente' : 'Conductor en línea · GPS reciente'}
      </strong>
      {display && <span>Última lectura GPS · {display}{stale && ' · Más de 10 minutos'}</span>}
    </div>;
  }
  const Reading = compact ? 'span' : 'p';
  return <Reading className={stale ? 'manual-trip-pending' : undefined}>
    {compact ? 'GPS' : 'Última lectura GPS'} · {display || 'Sin lecturas'}{stale && ' · Más de 10 minutos'}
  </Reading>;
}

export function ManualTripButton({ trip, onUpdated, available }) {
  const [open, setOpen] = useState(false);
  return open
    ? <ManualTripPanel trip={trip} onUpdated={onUpdated} onBack={() => setOpen(false)} backLabel="Cerrar registro" />
    : available && <button type="button" className="manual-trip-launch" onClick={() => setOpen(true)}>
      Registrar manualmente
    </button>;
}

export function ManualTripPanel({ trip, onUpdated, onBack, backLabel = 'Volver al listado', editing = false }) {
  const [saving, setSaving] = useState(false);
  const heading = useRef(null);

  useEffect(() => {
    heading.current?.focus();
  }, [trip.id]);

  return <section className="manual-trip-panel" aria-label={`Registro manual del viaje ${trip.code?.toUpperCase()}`}>
    <div className="manual-trip-panel-heading">
      <div><h2 ref={heading} tabIndex={-1}>{editing ? 'Editar viaje' : 'Registro manual'} · {trip.code?.toUpperCase()}</h2>
        {trip.origin && trip.destination && <p>{trip.origin} → {trip.destination}</p>}
      </div>
      <button type="button" className="secondary" disabled={saving} onClick={onBack}>{backLabel}</button>
    </div>
    <ManualTrip key={trip.id} trip={trip} editing={editing} onUpdated={onUpdated} onSavingChange={setSaving} />
  </section>;
}

const ecuadorTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Guayaquil', dateStyle: 'short', timeStyle: 'medium',
});
const localTime = value => ecuadorTime.format(new Date(value)).replace(' ', 'T');
const isoTime = value => new Date(value + '-05:00').toISOString();

function pointDraft(form) {
  const body = new FormData(form);
  for (const field of ['started_at', ...times.map(([key]) => key)]) {
    if (body.get(field)) body.set(field, isoTime(body.get(field)));
    else body.delete(field);
  }
  if (!body.get('files')?.size) body.delete('files');
  for (const [field] of odometers) if (!body.get(field)) body.delete(field);
  return body;
}

function PointForm({ point, startedAt, disabled, onSave, onDirty, onCorrect, endpoint, message, readOnly, canCorrect }) {
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [challenge, setChallenge] = useState('');
  const [code, setCode] = useState('');
  const [authorization, setAuthorization] = useState(null);
  const [changes, setChanges] = useState([]);
  const [corrected, setCorrected] = useState(false);
  const operation = useRef(null);
  const formRef = useRef(null);
  const codeInput = useRef(null);
  const correctionUrl = `${endpoint}/${point.position}`;
  const baseline = authorization?.point ?? point;
  const initialStart = authorization ? authorization.started_at : startedAt;
  const pointTimes = point.position === 0
    ? [['started_at', 'Salida del domicilio (opcional)'], ...times.filter(([field]) => field !== 'received_at')]
    : times;
  const documentLabel = point.position === 0 ? 'Guía de embarque' : 'Documento de entrega';
  const savedFields = [
    ...pointTimes.map(([field, label]) => ({ field, label, value: field === 'started_at' ? initialStart : baseline[field], time: true })),
    ...odometers.map(([field, label]) => ({ field, label, value: baseline[field] })),
  ];

  useEffect(() => {
    if (challenge && !authorization) codeInput.current?.focus();
    if (authorization) formRef.current?.querySelector('input[required]')?.focus();
  }, [challenge, authorization]);

  function correctionChanges(form) {
    const source = new FormData(form);
    const changes = savedFields.flatMap(({ field, label, value, time }) => {
      const input = source.get(field);
      if (value == null || !input) return [];
      const next = time ? isoTime(input) : Number(input);
      const before = time ? date(value) : value;
      const after = time ? date(next) : next;
      const unchanged = time ? localTime(value) === localTime(next) : Number(value) === next;
      return unchanged ? [] : [{ field, label, next, before, after }];
    });
    const files = source.getAll('files').filter(file => file.size);
    if (files.length) changes.push({
      field: 'files', label: documentLabel, before: 'Adjuntos actuales',
      after: files.map(file => file.name).join(', '), files,
    });
    return changes;
  }

  function cancelCorrection() {
    setChallenge('');
    setCode('');
    setAuthorization(null);
    setChanges([]);
    setError('');
    operation.current = null;
  }

  async function authorize() {
    setSaving(true);
    setError('');
    setCorrected(false);
    try {
      if (!challenge) {
        const result = await api(correctionUrl + '/code', { method: 'POST', signal: AbortSignal.timeout(30000) });
        setChallenge(result.challenge);
      } else {
        const result = await api(correctionUrl + '/unlock', {
          method: 'POST', body: { challenge, code }, signal: AbortSignal.timeout(10000),
        });
        setAuthorization(result);
        setCode('');
        operation.current = null;
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function formChanged() {
    operation.current = null;
    if (authorization) setChanges(correctionChanges(formRef.current));
    else onDirty(point.position, true);
  }

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setSaving(true);
    setError('');
    try {
      if (authorization) {
        const diff = correctionChanges(form);
        if (!diff.length) throw new Error('Modifica al menos un dato guardado del punto.');
        const body = new FormData();
        body.set('reason', new FormData(form).get('reason'));
        body.set('grant', authorization.grant);
        operation.current ??= createUuid();
        body.set('request_id', operation.current);
        for (const change of diff) {
          if (change.files) change.files.forEach(file => body.append('files', file));
          else body.set(change.field, change.next);
        }
        await onCorrect(correctionUrl, body, point.position);
        cancelCorrection();
        setCorrected(true);
        return;
      }
      const body = pointDraft(form);
      if (![...body.keys()].length) throw new Error('Ingresa al menos un dato del punto.');
      operation.current ??= createUuid();
      body.set('request_id', operation.current);
      await onSave(point.position, body);
      operation.current = null;
      form.reset();
      onDirty(point.position, false);
    } catch (err) {
      if (err.status && err.status < 500) operation.current = null;
      if (authorization && [403, 409].includes(err.status)) cancelCorrection();
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const missing = point.manual_pending ?? [
    ...(!point.arrived_at ? ['Llegada'] : []),
    ...(!point.departed_at ? ['Salida'] : []),
    ...(point.exception_resolved === false ? ['Incidencia por resolver'] : []),
  ];
  const complete = !missing.length;
  return <section className="manual-trip-point">
    <div className="manual-trip-point-heading">
      <h3>{point.position === 0 ? 'Embarque' : 'Entrega'} · {point.place.name}</h3>
      <span className={complete ? 'manual-trip-active' : 'manual-trip-pending'}>{complete ? 'Completo' : 'Incompleto'}</span>
      {missing.includes('Incidencia por resolver') && <span className="manual-trip-pending">Incidencia por resolver</span>}
    </div>
    {canCorrect && !authorization && !challenge && (point.arrival_file_id || savedFields.some(({ value }) => value != null))
      ? <button type="button" className="secondary" data-manual-edit disabled={disabled || saving} onClick={authorize}>
        {saving ? 'Solicitando código…' : 'Editar con código'}
      </button> : null}
    {challenge && !authorization && <div className="manual-correction">
      <p role="status">Ingresa el código enviado a tu correo para habilitar este punto.</p>
      <label>Código de seis dígitos
        <input ref={codeInput} type="text" inputMode="numeric" autoComplete="one-time-code" value={code} maxLength={6}
          onChange={event => setCode(event.target.value.replace(/\D/g, ''))} />
      </label>
      <div className="manual-trip-actions">
        <button type="button" disabled={disabled || saving || code.length !== 6} onClick={authorize}>Validar código</button>
        <button type="button" className="secondary" disabled={saving} onClick={cancelCorrection}>Cancelar</button>
      </div>
    </div>}
    <form ref={formRef} data-manual-position={point.position} data-manual-correcting={authorization ? 'true' : undefined} onSubmit={readOnly && !authorization ? event => event.preventDefault() : submit}
      onChange={formChanged} aria-label={point.place.name}>
      <fieldset disabled={disabled || saving}>
        <div className="manual-trip-fields">
          {savedFields.map(({ field, label, value, time }) => <TripField key={field} label={label}
            saved={time && value ? date(value) : value} editing={Boolean(authorization) && value != null}
            readOnly={readOnly} optional={label.includes('opcional')}>
            {time
              ? <input name={field} type="datetime-local" step={authorization ? 1 : 60}
                  defaultValue={authorization && value ? localTime(value) : undefined}
                  required={Boolean(authorization) && value != null} disabled={Boolean(authorization) && value == null} />
              : <input name={field} type="number" inputMode="decimal" min="0" max="99999999999" step="0.1"
                  defaultValue={authorization && value != null ? value : undefined}
                  required={Boolean(authorization) && value != null} disabled={Boolean(authorization) && value == null} />}
          </TripField>)}
          <TripField document optional readOnly={readOnly} label={documentLabel}
            saved={baseline.document_waived ? 'Eximido' : baseline.arrival_file_id ? 'Adjunto registrado' : null}
            editing={Boolean(authorization && baseline.arrival_file_id)}>
            <fieldset disabled={Boolean(authorization) && !baseline.arrival_file_id}>
              <DocumentInput key={authorization ? 'correct' : 'complete'} name="files" multiple compactPicker onFilesChange={formChanged} />
            </fieldset>
          </TripField>
        </div>
        {authorization ? <div className="manual-correction">
          <p role="status">Edición habilitada para este punto.</p>
          <label>Motivo de la corrección<input name="reason" minLength={5} maxLength={1000} required /></label>
          {changes.length > 0 && <ul>{changes.map(change =>
            <li key={change.field}><strong>{change.label}</strong> · {change.before} → {change.after}</li>)}</ul>}
          <div className="manual-trip-actions">
            <button type="submit" disabled={!changes.length}>{saving ? 'Guardando…' : 'Guardar corrección'}</button>
            <button type="button" className="secondary" onClick={cancelCorrection}>Cancelar edición</button>
          </div>
        </div> : !readOnly && <button type="submit">{saving ? 'Guardando…' : 'Guardar datos del punto'}</button>}
      </fieldset>
      {corrected && <p className="manual-trip-active" role="status">Corrección guardada en el historial.</p>}
      {error && <p className="catalog-error" role="alert">{error}</p>}
      <SaveMessage message={message} />
    </form>
  </section>;
}

function TripField({ label, saved, optional, children, readOnly, document, editing }) {
  const done = saved != null;
  const Field = document ? 'div' : 'label';
  return <Field data-manual-pending={!done && !optional && !readOnly ? '' : undefined} className={document ? 'manual-trip-field manual-trip-document' : 'manual-trip-field'}>
    <span>{label}</span>
    {!editing && (done || readOnly) ? <input type="text" value={saved ?? 'Sin registro'} readOnly aria-label={label} /> : children}
    <small className={done ? 'manual-trip-active' : optional ? undefined : 'manual-trip-pending'}>
      {editing ? 'Edición habilitada' : done ? 'Registrado' : optional ? 'Opcional' : 'Pendiente'}
    </small>
  </Field>;
}

function SaveMessage({ message }) {
  return <>
    {message?.conflicts?.length > 0 && <p className="manual-trip-pending" role="alert">
      Se conservaron los datos guardados de: {message.conflicts.join(', ')}.
      {message.changed && ' Se guardaron los campos que estaban vacíos.'}
    </p>}
    {message && !message.conflicts?.length && <p role="status">
      {message.changed ? 'Datos del punto guardados.' : 'Los datos ya estaban registrados.'}
    </p>}
  </>;
}

function ManualTrip({ trip, onUpdated, onSavingChange, editing }) {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(null);
  const [saving, setSaving] = useState(false);
  const requests = useRef(0);
  const section = useRef(null);
  const initialFocus = useRef(false);
  const closingRequest = useRef(null);
  const [selectedSurcharges, setSelectedSurcharges] = useState([]);
  const [company, setCompany] = useState(null);
  const [closeError, setCloseError] = useState('');
  const inFlight = useRef(false);
  const drafts = useRef(new Set());
  const setDirty = (position, dirty) => {
    if (dirty) {
      drafts.current.add(position);
      closingRequest.current = null;
    } else drafts.current.delete(position);
  };
  const endpoint = '/trips/' + trip.id + '/manual';

  const load = useCallback(async () => {
    const request = ++requests.current;
    try {
      const result = await api(endpoint, { signal: AbortSignal.timeout(8000) });
      if (request === requests.current) {
        setState(previous => ({
          ...result,
          started_at: drafts.current.has(0) && previous ? previous.started_at : result.started_at,
          stops: result.stops.map(point => drafts.current.has(point.position)
            ? previous?.stops.find(saved => saved.position === point.position) ?? point
            : point),
        }));
        setError('');
      }
    } catch (err) {
      if (request === requests.current) setError(err.message);
    }
  }, [endpoint]);

  useEffect(() => {
    load();
    const timer = setInterval(() => {
      if (!document.hidden && !inFlight.current) load();
    }, 10000);
    return () => {
      clearInterval(timer);
      requests.current++;
    };
  }, [load]);

  async function save(position, body) {
    if (inFlight.current) throw new Error('Espera a que termine el guardado.');
    inFlight.current = true;
    onSavingChange(true);
    setSaving(true);
    setMessage(null);
    const submittedRevision = state.revision;
    body.set('revision', String(submittedRevision));
    body.set('position', String(position));
    try {
      const result = await api(endpoint, { method: 'POST', body, signal: AbortSignal.timeout(30000) });
      setDirty(position, false);
      setMessage({ ...result, position });
      if (result.status === 'finalizado') drafts.current.clear();
      await load();
      if (onUpdated) await onUpdated().catch(() => {});
    } catch (err) {
      if (err.status === 409) await load();
      throw err;
    } finally {
      inFlight.current = false;
      onSavingChange(false);
      setSaving(false);
    }
  }

  async function correct(url, body, position) {
    if (inFlight.current) throw new Error('Espera a que termine el guardado.');
    inFlight.current = true;
    setSaving(true);
    onSavingChange(true);
    try {
      await api(url + '/correct', { method: 'POST', body, signal: AbortSignal.timeout(30000) });
      setDirty(position, false);
      setMessage(null);
      await load();
      if (onUpdated) await onUpdated().catch(() => {});
    } finally {
      inFlight.current = false;
      setSaving(false);
      onSavingChange(false);
    }
  }

  useEffect(() => {
    if (!state || initialFocus.current) return;
    initialFocus.current = true;
    const selector = editing ? '[data-manual-edit]' : '[data-manual-pending] :is(input:not([hidden]), button)';
    section.current?.querySelector(selector)?.focus({ preventScroll: true });
  }, [state, editing]);

  const companyId = company ?? String(state?.client?.id ?? '');
  const surchargeTotal = (state?.surcharge_options ?? []).reduce((sum, option) =>
    sum + (selectedSurcharges.includes(option.key) ? option.amount : 0), 0);

  async function finish(event) {
    event.preventDefault();
    setCloseError('');
    try {
      if (!companyId) throw new Error('Selecciona la empresa cliente.');
      const body = new FormData();
      const pointDrafts = [];
      for (const form of section.current.querySelectorAll('form[data-manual-position]')) {
        if (form.dataset.manualCorrecting) throw new Error('Guarda o cancela la corrección abierta antes de finalizar.');
        if (!form.reportValidity()) return;
        const draft = pointDraft(form);
        const files = draft.getAll('files');
        draft.delete('files');
        if ([...draft.keys()].length || files.length) {
          pointDrafts.push({ ...Object.fromEntries(draft), position: form.dataset.manualPosition, file_count: files.length });
          for (const file of files) body.append('files', file);
        }
      }
      if (body.getAll('files').reduce((total, file) => total + file.size, 0) > 24 * 1024 * 1024) throw new Error('Guarda los adjuntos de algún punto primero. El máximo por guardado es 24 MB.');
      if (body.getAll('files').length > 10) throw new Error('Guarda primero los adjuntos de algún punto. Puedes enviar hasta 10 archivos por guardado.');
      closingRequest.current ??= createUuid();
      body.set('request_id', closingRequest.current);
      body.set('finalize', 'true');
      body.set('client_id', companyId);
      body.set('surcharges', JSON.stringify(selectedSurcharges));
      body.set('drafts', JSON.stringify(pointDrafts));
      await save(0, body);
      closingRequest.current = null;
    } catch (err) {
      if (err.status && err.status < 500) closingRequest.current = null;
      setCloseError(err.message);
    }
  }

  const driverStarted = state?.driver_started_at || trip.driver_started_at || trip.metadata?.driver_started_at;
  return <section ref={section} className="manual-trip" aria-label="Registro manual">
    {driverStarted && <p className="manual-trip-active" role="status">
      {trip.is_test ? 'Seguimiento GPS de prueba iniciado' : 'El conductor inició el viaje desde la app'}. {date(driverStarted)}
    </p>}
    <GpsReading observedAt={state?.last_observed_at ?? trip.last_observed_at} showActivity loading={!state && !error} />
    {error && <p className="catalog-error" role="alert">{error} <button className="secondary" onClick={load}>Reintentar</button></p>}
    {!state && !error && <p role="status">Cargando puntos…</p>}
    {state && !active(state.status) && <p role="status">Registro manual cerrado.</p>}
    {state && <>{active(state.status) && <p>Hora de Ecuador continental. Completa la llegada y salida de cada punto. Las guías y el kilometraje son opcionales.</p>}
      {state.stops.map(point => <PointForm key={point.position} point={point} startedAt={state.started_at} disabled={saving} readOnly={!active(state.status)} onSave={save} onDirty={setDirty} onCorrect={correct} endpoint={endpoint} canCorrect={state.status !== 'cancelado'} message={message?.position === point.position ? message : null} />)}
      {active(state.status) ? <form className="manual-trip-point manual-trip-close" onSubmit={finish}>
        <fieldset disabled={saving}>
          <h3>Cierre y recargos</h3>
          <label>Empresa cliente
            <select required disabled={Boolean(state.pricing_client_id)} value={companyId} onChange={event => { setCompany(event.target.value); closingRequest.current = null; }}>
              <option value="">Selecciona una empresa</option>
              {state.client?.id && !state.clients?.some(client => String(client.id) === String(state.client.id)) &&
                <option value={state.client.id}>{state.client.name} (histórica)</option>}
              {state.clients?.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}
            </select>
          </label>
          <div className="manual-surcharge-options">
            {state.surcharge_options?.map(option => <label key={option.key}>
              <input type="checkbox" checked={selectedSurcharges.includes(option.key)} onChange={event => {
                closingRequest.current = null;
                const checked = event.target.checked;
                setSelectedSurcharges(previous => checked ? [...previous, option.key] : previous.filter(key => key !== option.key));
              }} />
              <span>{option.label}</span><strong>+ ${money(option.amount)}</strong>
            </label>)}
          </div>
          <p>Flete base <strong>${money(state.base_amount)}</strong></p>
          <p aria-live="polite">Precio final <strong>${money(Number(state.base_amount) + surchargeTotal)}</strong></p>
          <button type="submit">{saving ? 'Guardando…' : 'Finalizar viaje'}</button>
          {closeError && <p className="catalog-error" role="alert">{closeError}</p>}
        </fieldset>
      </form> : <section className="manual-trip-point">
        {state.client?.name && <p>Empresa cliente · {state.client.name}</p>}
        {state.surcharge_options?.filter(option => state.surcharges?.[option.key]).map(option =>
          <p key={option.key}>{option.label} · ${money(state.surcharges[option.key])}</p>)}
        <p>Precio final <strong>${money(state.amount)}</strong></p>
      </section>}
    </>}
  </section>;
}
