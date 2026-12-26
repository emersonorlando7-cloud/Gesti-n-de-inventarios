/* Comunicación con el servidor. Guarda en el dispositivo lo último que vio y las ventas hechas sin señal. */
const RED = (() => {
  let db;
  const promesa = (r) => new Promise((ok, mal) => { r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
  const tabla = (t, modo = 'readonly') => db.transaction(t, modo).objectStore(t);

  async function abrir() {
    const r = indexedDB.open('cuadre-plataforma', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('estado'); r.result.createObjectStore('cola', { keyPath: 'id' }); };
    db = await promesa(r);
  }
  async function pedir(metodo, ruta, cuerpo, segundos = 15) {
    let r, datos;
    try {
      r = await fetch('/api/' + ruta, { method: metodo, headers: cuerpo ? { 'Content-Type': 'application/json' } : {}, body: cuerpo && JSON.stringify(cuerpo), signal: AbortSignal.timeout(segundos * 1000), cache: 'no-store' });
      datos = await r.json();
    } catch { r = null; }
    if (!r || [502, 503, 504].includes(r.status)) throw Object.assign(new Error('No hay conexión con el servidor. Intente de nuevo.'), { red: true });
    if (!r.ok) throw Object.assign(new Error(datos.error || 'Algo falló.'), { estado: r.status, codigo: datos.codigo });
    return datos;
  }
  return {
    abrir, pedir,
    get: (ruta) => pedir('GET', ruta),
    post: (ruta, d = {}, s) => pedir('POST', ruta, d, s),
    leerEstado: () => promesa(tabla('estado').get('ultimo')),
    guardarEstado: (x) => promesa(tabla('estado', 'readwrite').put(x, 'ultimo')),
    borrarEstado: () => promesa(tabla('estado', 'readwrite').clear()),
    cola: async () => (await promesa(tabla('cola').getAll())).sort((a, b) => a.datos.fecha - b.datos.fecha),
    encolar: (x) => promesa(tabla('cola', 'readwrite').put(x)),
    desencolar: (id) => promesa(tabla('cola', 'readwrite').delete(id)),
  };
})();
