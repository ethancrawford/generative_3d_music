// Debounced autosave with an honest status.
//
//   idle    nothing to save and nothing has been saved yet
//   dirty   changes waiting for the debounce timer
//   saving  a write is in flight
//   saved   last write succeeded and nothing changed since
//   failed  last write failed; the change stays in memory and is retried on
//           the next change (or flush)
//
// Changes made while a write is in flight are never lost: a follow-up write
// runs straight after. Timers are injectable so tests don't need real delays.

function createAutosave({
  save,
  delayMs = 500,
  onStatus = () => {},
  timers = {},
}) {
  // Browsers throw "Illegal invocation" if setTimeout is called as a method of
  // another object, so the functions are held as plain locals and never
  // invoked via `timers.`.
  const setTimer = timers.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = timers.clearTimeout ?? ((id) => clearTimeout(id));

  let status = 'idle';
  let dirty = false;
  let timer = null;
  let inFlight = null;

  function setStatus(next) {
    if (next === status) return;
    status = next;
    onStatus(status);
  }

  async function run() {
    // One writer at a time; a change during a write is picked up by the loop.
    while (dirty) {
      dirty = false;
      setStatus('saving');
      try {
        await save();
      } catch (error) {
        dirty = true; // keep it; the next change or flush retries
        setStatus('failed');
        return false;
      }
    }
    setStatus('saved');
    return true;
  }

  function start() {
    if (inFlight) return inFlight;
    inFlight = run().finally(() => { inFlight = null; });
    return inFlight;
  }

  return {
    get status() { return status; },
    get hasUnsavedChanges() { return dirty || inFlight !== null; },

    /** Call after every mutation. */
    changed() {
      dirty = true;
      if (timer !== null) clearTimer(timer);
      if (inFlight) { setStatus('saving'); return; } // loop in run() will pick it up
      setStatus('dirty');
      timer = setTimer(() => { timer = null; start(); }, delayMs);
    },

    /**
     * Save now (cancelling the debounce) and wait for it. Resolves true if
     * everything is saved, false if the write failed.
     */
    async flush() {
      if (timer !== null) { clearTimer(timer); timer = null; }
      if (inFlight) await inFlight;
      if (!dirty) return true;
      return start();
    },
  };
}

export { createAutosave };
