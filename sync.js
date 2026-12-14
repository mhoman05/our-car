/* CarSync v2: shared sync module, runs in the page and in Node tests.
   Protocol (POST-only, key in body - never in URL):
     read:  POST {key, action:'read'}              -> latest spot object or {}
     write: POST {key, action:'write', spot:{...}} -> {ok:true, spot}
   Failures come back as {error:...} (Apps Script cannot set HTTP status codes),
   so both HTTP errors and body errors are treated as sync failures. */
(function(root, factory){
  if (typeof module !== 'undefined') module.exports = factory();
  else root.CarSync = factory();
})(typeof self !== 'undefined' ? self : this, function(){
  function makeClient(opts){
    const storage = opts.storage;               // getItem/setItem/removeItem
    const fetchFn = opts.fetchFn || fetch;
    const url = opts.base;                      // the web app /exec URL (no key in it)
    const key = opts.key;
    async function call(payload){
      // text/plain keeps this a simple request: no CORS preflight, which Apps Script cannot answer. Body is still JSON.
      const r = await fetchFn(url, {method:'POST', headers:{'Content-Type':'text/plain;charset=UTF-8'}, body: JSON.stringify(payload)});
      if (!r.ok) throw new Error('sync http failed: ' + r.status);
      const j = await r.json();
      if (j && j.error) throw new Error('sync denied: ' + j.error);
      return j;
    }
    async function getShared(){
      const j = await call({key: key, action: 'read'});
      return (j && j.id) ? j : null;
    }
    async function push(spot){
      const j = await call({key: key, action: 'write', spot: spot});
      return j.spot;
    }
    function saveLocal(spot){ storage.setItem('pendingSpot', JSON.stringify(spot)); return spot; }
    function getPending(){ const s = storage.getItem('pendingSpot'); return s ? JSON.parse(s) : null; }
    function clearPending(){ storage.removeItem('pendingSpot'); }
    async function flushPending(){
      const p = getPending();
      if (!p) return null;
      const shared = await push(p);   // idempotent by spot id: retry after a lost confirmation is a safe duplicate
      clearPending();
      return shared;
    }
    async function clearShared(){ await call({key: key, action: 'clear'}); return true; }
    return {getShared, push, saveLocal, getPending, clearPending, flushPending, clearShared};
  }
  return {makeClient};
});
