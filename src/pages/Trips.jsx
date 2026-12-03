import ManualTripTable from '../components/catalog/ManualTripTable.jsx';
import { GpsReading, ManualTripPanel } from '../components/catalog/ManualTrip.jsx';
import TripPreparation from '../components/catalog/TripPreparation.jsx';
import BulkDelete from '../components/catalog/BulkDelete.jsx';
import CreateTrip from '../components/catalog/CreateTrip.jsx';
import {useState} from 'react';
import DeleteRecord from '../components/catalog/DeleteRecord.jsx';
import { money, date } from "../services/format.js";
export default function Trips({
  admin,
  data,
  users,
  vehicles,
  run,
  refresh,
  refreshTrips,
  submit,
  detail,
  audit,
}) {
  const [selectionMode,SelectionMode]=useState(false);
  const [selected,Selected]=useState([]),[bulk,Bulk]=useState(false);
  const [deleting,Deleting]=useState(null),[creating,Creating]=useState(false);
  const [management, setManagement] = useState(false);
  const [manualSelection, setManualSelection] = useState(null);
  const manualTrip = data.find(trip => trip.id === manualSelection?.id);

  if (admin && manualTrip) return <ManualTripPanel trip={manualTrip} onUpdated={refreshTrips}
    editing={manualSelection.editing} onBack={() => setManualSelection(null)} backLabel={management ? 'Volver al listado' : 'Volver a viajes'} />;
  if (admin && management) return <ManualTripTable trips={data} onSelect={id => setManualSelection({ id })}
    onEdit={id => setManualSelection({ id, editing: true })} onDetail={id => run(() => detail(id))} onClose={() => setManagement(false)} />;

  return (
    <>
      {deleting&&<DeleteRecord resource="trips" id={deleting.id} label={deleting.code} onClose={()=>Deleting(null)} onDeleted={refresh}/>}
      {bulk&&<BulkDelete resource="trips" rows={data.filter(t=>selected.includes(String(t.id)))} onClose={()=>Bulk(false)} onDeleted={async()=>{Selected([]);await refresh()}}/>}<h1>Viajes</h1>
      <p>Consulta y registra los movimientos del viaje.</p>
      <div className="manual-trip-actions">
        <button onClick={()=>Creating(true)}>Crear viaje</button>
        {admin && <button type="button" className="secondary" onClick={() => setManagement(true)}>Gestionar manual</button>}
        {admin && <button type="button" className="secondary" aria-pressed={selectionMode}
          onClick={() => { SelectionMode(!selectionMode); Selected([]); }}>
          {selectionMode ? 'Cancelar eliminación masiva' : 'Activar eliminación masiva'}
        </button>}
      </div>
      {creating && <CreateTrip admin={admin} onClose={() => Creating(false)} onCreated={refresh} />}
      {admin && selectionMode && <div className="catalog-footer manual-trip-actions">
        <button type="button" className="secondary" onClick={() => Selected(data.map(t => String(t.id)))}>Seleccionar todos los visibles</button>
        <button type="button" className="secondary" onClick={() => Selected([])}>Quitar selección</button>
        <button type="button" className="danger" disabled={!data.some(t => selected.includes(String(t.id)))} onClick={() => Bulk(true)}>Eliminar seleccionados</button>
      </div>}
      <div className="cards">
        {data.map(t => {
          const isOpen = ['creado', 'en_curso'].includes(t.status);
          const manualAvailable = admin && !!t.metadata?.origin_place && !!t.metadata?.destination_places?.length;
          const pending = manualAvailable && isOpen;
          const ready = t.operation_status === 'listo_cierre_manual';
          return <article key={t.id} className={pending && !ready ? 'manual-trip-incomplete' : undefined}>
            {admin&&selectionMode&&<label><input type="checkbox" style={{width:'auto'}} checked={selected.includes(String(t.id))} onChange={e=>Selected(e.target.checked?[...selected,String(t.id)]:selected.filter(id=>id!==String(t.id)))}/> Seleccionar</label>}<div className="row">
              <h3>{t.code?.toUpperCase()}{t.is_test && ' · PRUEBA'}</h3>
              <span className="badge">{({listo_cierre_manual:'Pendiente de finalizar',recorrido_terminado_pendientes:'Recorrido terminado · documentos pendientes',pendiente_revision:'Pendiente de revisión',salida_por_confirmar:'Salida por confirmar',esperando_fuera:'Esperando fuera del lugar'})[t.operation_status]||t.status.replace('_',' ')}</span>
            </div>
            <p>
              {t.origin || "Origen"} → {t.destination || "Destino"}
            </p>
            <p>
              {t.plate}{admin&&t.driver&&' · '+t.driver}
            </p>
            {pending && <div className="manual-trip-card-notices">
              <span className={ready ? 'manual-trip-active' : 'manual-trip-pending'}>{ready ? 'Listo para finalizar' : 'Incompleto'}</span>
              {t.driver_started_at && <span className="manual-trip-active" role="status" title={date(t.driver_started_at)}>
                {t.is_test ? 'GPS de prueba iniciado' : 'Iniciado desde la app'}
              </span>}
              <GpsReading observedAt={t.last_observed_at} compact />
            </div>}
            {admin&&<p>Ingreso ${money(t.amount)} · Gastos ${money(t.expenses)}</p>}
            <div className="manual-trip-actions">
              <button type="button" onClick={() => run(() => detail(t.id))}>Abrir viaje</button>
              {!admin && isOpen && <TripPreparation id={t.id} />}
              {admin && <button type="button" className="danger" onClick={() => Deleting(t)}>Eliminar viaje</button>}
              {pending && <button type="button" onClick={() => setManualSelection({ id: t.id })}>Registrar manualmente</button>}
            </div>
          </article>;
        })}
        {!data.length && <p>No hay viajes registrados.</p>}
      </div>
    </>
  );
}
