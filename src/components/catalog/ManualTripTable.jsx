import ResponsiveTable from '../common/ResponsiveTable.jsx';
import { useEffect, useRef } from 'react';
import { GpsReading } from './ManualTrip.jsx';

const statusLabels = { creado: 'Creado', en_curso: 'En curso', finalizado: 'Finalizado', cancelado: 'Cancelado' };

export default function ManualTripTable({ trips, onSelect, onEdit, onDetail, onClose }) {
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, []);

  return <section className="manual-trip-panel" aria-labelledby="manual-trip-table-title">
    <div className="manual-trip-panel-heading">
      <h2 id="manual-trip-table-title" ref={heading} tabIndex={-1}>Gestionar manual</h2>
      <button type="button" className="secondary" onClick={onClose}>Volver a viajes</button>
    </div>
    {trips.length ? <div className="manual-trip-table" tabIndex={0} role="region" aria-label="Tabla de viajes">
      <ResponsiveTable primary={[0, 2, 3, 4]}>
        <thead><tr><th scope="col">Viaje y ruta</th><th scope="col">Conductor y vehículo</th><th scope="col">Estado y GPS</th><th scope="col">Pendientes</th><th scope="col">Acciones</th></tr></thead>
        <tbody>{trips.map(trip => {
          const open = ['creado', 'en_curso'].includes(trip.status);
          const hasRoute = Boolean(trip.metadata?.origin_place && trip.metadata?.destination_places?.length);
          const missing = trip.manual_progress?.filter(point => point.missing.length);
          return <tr key={trip.id}>
            <th scope="row">{trip.code?.toUpperCase()}{trip.is_test && ' · PRUEBA'}<span>{trip.origin || 'Origen'} → {trip.destination || 'Destino'}</span>{trip.client && <span>{trip.client}</span>}</th>
            <td>{trip.driver || 'Sin conductor'}<span>{trip.plate || 'Sin placa'}</span></td>
            <td>{statusLabels[trip.status] ?? trip.status}<div><GpsReading observedAt={trip.last_observed_at} compact /></div></td>
            <td>{hasRoute && (missing ? missing.length
              ? <ul>{missing.map((point, index) => <li key={index}>{point.name} · {point.missing.join(', ')}</li>)}</ul>
              : 'Sin pendientes' : 'Consulta el registro')}</td>
            <td><div className="manual-trip-actions">
              {hasRoute && <button type="button" onClick={() => onSelect(trip.id)}>{open ? missing?.length === 0 ? 'Revisar cierre' : 'Completar' : 'Ver'}</button>}
              {open && hasRoute && <button type="button" className="secondary" onClick={() => onEdit(trip.id)}>Editar</button>}
              {!hasRoute && <button type="button" className="secondary" onClick={() => onDetail(trip.id)}>Ver viaje</button>}
            </div></td>
          </tr>;
        })}</tbody>
      </ResponsiveTable>
    </div> : <p>No hay viajes registrados.</p>}
  </section>;
}
