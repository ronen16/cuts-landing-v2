// landing_leads as the API meets it through PostgREST: the unique client_id, the two ways a
// clash is resolved, filters on a column or on raw->>key, and updates that say what they changed.

function readColumn(row, column) {
  const [name, key] = column.split('->>');
  const value = row[name];
  return key ? (value || {})[key] : value;
}

function passes(row, column, condition) {
  const value = readColumn(row, column) ?? null;
  if (condition === 'is.null') return value === null;
  if (condition === 'not.is.null') return value !== null;
  const [, operator, wanted] = condition.match(/^(\w+)\.(.*)$/s);
  if (value === null) return false;
  if (operator === 'eq') return String(value) === wanted;
  if (operator === 'neq') return String(value) !== wanted;
  if (operator === 'gte') return String(value) >= wanted;
  if (operator === 'in') return wanted.slice(1, -1).split(',').includes(String(value));
  throw new Error(`unknown filter: ${column}=${condition}`);
}

const NOT_FILTERS = new Set(['select', 'on_conflict', 'order', 'limit']);

export function fakeStore() {
  const rows = new Map();
  const store = { rows, down: false };
  store.put = (row) => rows.set(row.client_id, { monday_item_id: null, raw: null, ...row });

  const matching = (params) => [...rows.values()].filter((row) => (
    [...params].every(([column, condition]) => NOT_FILTERS.has(column) || passes(row, column, condition))
  ));

  function insert(row, prefer) {
    const held = rows.get(row.client_id);
    if (held && prefer.includes('ignore-duplicates')) return [];
    if (held) Object.assign(held, row);
    else store.put({ created_at: new Date().toISOString(), ...row });
    return [rows.get(row.client_id)];
  }

  store.answer = async (address, init = {}) => {
    if (store.down) return Response.json({ message: 'down' }, { status: 503 });
    const params = new URL(address).searchParams;
    const prefer = (init.headers || {}).Prefer || '';
    // Taken as they are when the request arrives: the database serves one write at a time.
    if (init.method === 'POST') {
      return Response.json(structuredClone(insert(JSON.parse(init.body), prefer)), { status: 201 });
    }
    const found = matching(params);
    if (init.method !== 'PATCH') return Response.json(structuredClone(found));
    for (const row of found) Object.assign(row, JSON.parse(init.body));
    return prefer.includes('return=representation')
      ? Response.json(structuredClone(found))
      : new Response(null, { status: 204 });
  };
  return store;
}

export function fakeRes() {
  const res = { statusCode: 200, headers: {}, body: undefined, ended: false };
  res.setHeader = (name, value) => { res.headers[name] = value; };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  res.end = () => { res.ended = true; return res; };
  return res;
}
