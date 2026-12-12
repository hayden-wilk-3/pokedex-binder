// In-memory stand-in for @supabase/supabase-js, used only by tests/vite.mock.config.mjs
// so the signed-in UI can be exercised in a browser without a real project.
const db = (window.__mockdb = window.__mockdb || {
  profiles: [{ id: "u1", email: "tester@example.com", currency: "USD", is_pro: false, lifetime: false, pro_plan: null, stripe_customer_id: null }],
  cards: [],
  price_history: [],
  files: {},
});
const LIMIT = 15;
const user = { id: "u1", email: "tester@example.com" };
let session = { access_token: "tok", user };
const listeners = [];

function query(table) {
  let filters = [];
  let mode = "select";
  let payload = null;
  let single = false;
  let maybe = false;
  let returning = false;
  let range = null;
  let limitN = null;
  const rows = () => db[table].filter((r) => filters.every(([k, v]) => r[k] === v));
  const run = () => {
    let data = null;
    let error = null;
    if (mode === "insert") {
      const out = [];
      for (const r of payload) {
        if (table === "cards") {
          const mine = db.cards.filter((c) => c.user_id === r.user_id);
          const pro = db.profiles.find((p) => p.id === r.user_id)?.is_pro;
          if (!pro && mine.length >= LIMIT) return { data: null, error: { message: "FREE_LIMIT: the free plan holds 15 cards" } };
          const used = new Set(mine.map((c) => (c.page - 1) * 9 + (c.slot - 1)));
          let i = 0;
          while (used.has(i)) i++;
          const row = { ...r, id: crypto.randomUUID(), entry_no: mine.reduce((m, c) => Math.max(m, c.entry_no), 0) + 1 };
          if (!row.page || !row.slot || used.has((row.page - 1) * 9 + row.slot - 1)) { row.page = Math.floor(i / 9) + 1; row.slot = (i % 9) + 1; }
          db.cards.push(row);
          out.push(row);
        }
      }
      data = out;
    } else if (mode === "update") {
      const list = rows();
      for (const r of list) Object.assign(r, payload);
      data = list.map((r) => ({ ...r }));
    } else if (mode === "delete") {
      const keep = db[table].filter((r) => !filters.every(([k, v]) => r[k] === v));
      db[table] = keep;
      data = [];
    } else {
      data = rows().map((r) => ({ ...r }));
      if (range) data = data.slice(range[0], range[1] + 1);
      if (limitN) data = data.slice(0, limitN);
    }
    if (single || maybe) data = data && data[0] ? data[0] : null;
    if (single && !data) error = { message: "not found" };
    return { data, error };
  };
  const b = {
    select() { returning = true; return b; },
    insert(rows) { mode = "insert"; payload = rows; return b; },
    update(p) { mode = "update"; payload = p; return b; },
    delete() { mode = "delete"; return b; },
    eq(k, v) { filters.push([k, v]); return b; },
    in() { return b; },
    order() { return b; },
    range(a, z) { range = [a, z]; return b; },
    limit(n) { limitN = n; return b; },
    single() { single = true; return b; },
    maybeSingle() { maybe = true; return b; },
    then(res, rej) { return Promise.resolve(run()).then(res, rej); },
  };
  return b;
}

export function createClient() {
  return {
    auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange: (cb) => { listeners.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      signOut: async () => { session = null; listeners.forEach((l) => l("SIGNED_OUT", null)); return { error: null }; },
      signInWithPassword: async () => { session = { access_token: "tok", user }; listeners.forEach((l) => l("SIGNED_IN", session)); return { error: null }; },
      signUp: async () => ({ data: { session: null }, error: null }),
      resetPasswordForEmail: async () => ({ error: null }),
      updateUser: async () => ({ error: null }),
      signInWithOAuth: async () => ({ error: null }),
    },
    from: query,
    storage: {
      from: () => ({
        upload: async (path, blob) => { db.files[path] = URL.createObjectURL(blob); return { error: null }; },
        remove: async (paths) => { paths.forEach((p) => delete db.files[p]); return { error: null }; },
        list: async (prefix) => ({ data: Object.keys(db.files).filter((k) => k.startsWith(prefix + "/")).map((k) => ({ id: k, name: k.split("/")[1] })) }),
        createSignedUrls: async (paths) => ({ data: paths.map((p) => ({ path: p, signedUrl: db.files[p] || null })), error: null }),
      }),
    },
  };
}
