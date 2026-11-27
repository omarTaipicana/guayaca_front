import { useState } from 'react';
import DocumentInput from '../common/DocumentInput.jsx';
import OdometerHint from './OdometerHint.jsx';
import { api } from '../../services/api.js';
import { date, money } from '../../services/format.js';

export default function TripExpenses({ tripId, expenses, odometer, run, refresh }) {
  const [type, setType] = useState('combustible');
  const total = expenses.reduce((sum, expense) => sum + Number(expense.amount), 0);

  function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    run(async () => {
      await api('/trips/' + tripId + '/expenses', { method: 'POST', body });
      form.reset();
      setType('combustible');
      await refresh();
    });
  }

  return <details>
    <summary>Gastos del viaje (opcional) · {expenses.length} · ${money(total)}</summary>
    {expenses.map(expense => <p key={expense.id}>
      {date(expense.created_at)} · {expense.type} · ${money(expense.amount)} · {expense.notes}
    </p>)}
    <form className="grid" onSubmit={submit}>
      <label>Tipo
        <select name="type" value={type} onChange={event => setType(event.target.value)}>
          <option value="combustible">Combustible</option>
          <option value="peaje">Peaje</option>
        </select>
      </label>
      {type === 'combustible' && <label>Kilometraje al cargar combustible
        <OdometerHint value={odometer} />
        <input name="odometer" type="number" min="0" max="99999999999" step="0.1" required />
      </label>}
      <label>Valor USD<input name="amount" type="number" min="0" step="0.01" required /></label>
      <label>Detalle<input name="notes" /></label>
      <label>Foto del recibo<DocumentInput name="receipt" accept="image/jpeg,image/png,image/webp" required /></label>
      <button>Guardar gasto y recibo</button>
    </form>
  </details>;
}
