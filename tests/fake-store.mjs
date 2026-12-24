// landing_leads as the API meets it through PostgREST: the unique client_id, the two ways a
// clash is resolved, filters on a column or on raw->>key, updates that say what they changed, and
// a read's own columns, order and limit.

function readColumn(row, column) {
  const [name, key] = column.split('->>');
  const value = row[name];
  return key ? (value || {})[key] : value;
}

// "(status.is.null,status.neq.x)": every part is a column and its condition.
const partsOf = (list) => list.slice(1, -1).split(',').map((part) => part.split(/\.(.*)/s));

function passes(row, column, condition) {
  if (column === 'or') return partsOf(condition).some(([one, its]) => passes(row, one, its));
  const value = readColumn(row, column) ?? null;
  if (condition === 'is.null') return value === null;
  if (condition === 'not.is.null') return value !== null;
  const [, operator, wanted] = condition.match(/^(\w+)\.(.*)$/s);
  if (value === null) return false;
  if (operator === 'eq') return String(value) === wanted;
  if (operator === 'neq') return String(value) !== wanted;
  if (operator === 'gte') return String(value) >= wanted;
  if (operator === 'lte') return String(value) <= wanted;
  if (operator === 'in') return wanted.slice(1, -1).split(',').includes(String(value));
  throw new Error(`unknown filter: ${column}=${condition}`);
}

const NOT_FILTERS = new Set(['select', 'on_conflict', 'order', 'limit']);

// "site:raw->>site" is raw->>site under the name site.
function chosen(row, select) {
  if (!select) return row;
  return Object.fromEntries(select.split(',').map((one) => {
    const [, name, column] = one.match(/^(?:(\w+):)?(.*)$/);
    return [name ?? column, readColumn(row, column) ?? null];
  }));
}

function listed(rows, params) {
  const [column, direction] = (params.get('order') ?? '').split('.');
  const sign = direction === 'desc' ? -1 : 1;
  const sorted = column ? rows.toSorted((a, b) => (a[column] < b[column] ? -sign : sign)) : rows;
  return sorted.slice(0, Number(params.get('limit') ?? Infinity));
}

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
    const told = (list) => {
      const seen = list.map((row) => chosen(row, params.get('select')));
      return Response.json(structuredClone(seen));
    };
    if (init.method !== 'PATCH') return told(listed(found, params));
    for (const row of found) Object.assign(row, JSON.parse(init.body));
    return prefer.includes('return=representation')
      ? told(found)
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
