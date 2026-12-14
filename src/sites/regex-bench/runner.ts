// Runs patterns in a Web Worker so a runaway pattern can be stopped.
// Only call createRunner from an effect or a handler.

export type Hit = {
  i: number
  s: string
  g: (string | undefined)[]
  n: Record<string, string | undefined> | null
  d: ([number, number] | undefined)[] | null
}

export type Job = { pattern: string; flags: string; text: string; replace: string; yes: string[]; no: string[] }

export type Result =
  | { ok: true; hits: Hit[]; capped: boolean; replaced: string; yes: boolean[]; no: boolean[]; ms: number }
  | { ok: false; error: string }

export const MATCH_CAP = 1000
export const TIME_LIMIT_MS = 1500

const WORKER_SRC = `
const CAP = ${MATCH_CAP};
self.onmessage = (e) => {
  const { id, job } = e.data;
  const t0 = performance.now();
  try {
    let re, hasD = true;
    try { re = new RegExp(job.pattern, job.flags + 'd'); } catch (err) { hasD = false; re = new RegExp(job.pattern, job.flags); }
    const pack = (m) => ({
      i: m.index, s: m[0], g: Array.from(m).slice(1),
      n: m.groups ? Object.assign({}, m.groups) : null,
      d: hasD && m.indices ? Array.from(m.indices).slice(1).map((x) => x ? [x[0], x[1]] : undefined) : null,
    });
    const hits = []; let capped = false;
    const text = job.text;
    re.lastIndex = 0;
    if (re.global) {
      let m;
      while ((m = re.exec(text)) !== null) {
        hits.push(pack(m));
        if (hits.length >= CAP) { capped = true; break; }
        if (m[0] === '') {
          const at = m.index;
          const wide = (re.unicode || re.unicodeSets) && at < text.length - 1 && text.charCodeAt(at) >= 0xd800 && text.charCodeAt(at) <= 0xdbff;
          re.lastIndex = at + (wide ? 2 : 1);
          if (re.lastIndex > text.length) break;
        }
      }
    } else {
      const m = re.exec(text);
      if (m) hits.push(pack(m));
    }
    const replaced = text.replace(new RegExp(job.pattern, job.flags), job.replace);
    const one = new RegExp(job.pattern, job.flags.replace('g', ''));
    const test = (line) => { one.lastIndex = 0; return one.test(line); };
    const yes = job.yes.map(test), no = job.no.map(test);
    self.postMessage({ id, res: { ok: true, hits, capped, replaced, yes, no, ms: performance.now() - t0 } });
  } catch (err) {
    self.postMessage({ id, res: { ok: false, error: String(err && err.message || err) } });
  }
};
`

export type Runner = {
  run: (job: Job, done: (r: Result | 'timeout') => void) => void
  dispose: () => void
}

export function createRunner(): Runner {
  const url = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }))
  let worker = new Worker(url)
  let seq = 0
  let timer = 0
  let pending: ((r: Result | 'timeout') => void) | null = null

  const listen = (w: Worker) => {
    w.onmessage = (e: MessageEvent<{ id: number; res: Result }>) => {
      if (e.data.id !== seq || !pending) return
      window.clearTimeout(timer)
      const cb = pending
      pending = null
      cb(e.data.res)
    }
  }
  listen(worker)

  const restart = () => {
    worker.terminate()
    worker = new Worker(url)
    listen(worker)
  }

  return {
    run(job, done) {
      // A job still running when a new one arrives may be stuck, so start fresh.
      if (pending) restart()
      window.clearTimeout(timer)
      seq++
      pending = done
      worker.postMessage({ id: seq, job })
      timer = window.setTimeout(() => {
        if (!pending) return
        const cb = pending
        pending = null
        restart()
        cb('timeout')
      }, TIME_LIMIT_MS)
    },
    dispose() {
      window.clearTimeout(timer)
      pending = null
      worker.terminate()
      URL.revokeObjectURL(url)
    },
  }
}
