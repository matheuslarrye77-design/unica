const SUPABASE_TIMEOUT_MS = 2500;
const BLOB_TIMEOUT_MS = 2000;
const COOLDOWN_MS = 20000;

let supabaseDownUntil = 0;
let blobDownUntil = 0;

export function supabaseTimeoutMs() {
  return SUPABASE_TIMEOUT_MS;
}

export function blobTimeoutMs() {
  return BLOB_TIMEOUT_MS;
}

export function supabaseAvailable() {
  return Date.now() >= supabaseDownUntil;
}

export function blobAvailable() {
  return Date.now() >= blobDownUntil;
}

export function noteSupabaseSuccess() {
  supabaseDownUntil = 0;
}

export function noteBlobSuccess() {
  blobDownUntil = 0;
}

export function noteSupabaseFailure(kind = 'unknown') {
  const reason = String(kind || 'unknown');
  if (reason === 'timeout' || reason === 'network' || reason === 'unknown' || reason === 'unavailable') {
    supabaseDownUntil = Date.now() + COOLDOWN_MS;
  }
}

export function noteBlobFailure(kind = 'unknown') {
  const reason = String(kind || 'unknown');
  if (reason === '403' || reason === 'timeout' || reason === 'network' || reason === '0') {
    blobDownUntil = Date.now() + COOLDOWN_MS;
  }
}

export async function withTimeout(task, ms) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve(task),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'timeout' })), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function resetRemoteGate() {
  supabaseDownUntil = 0;
  blobDownUntil = 0;
}
