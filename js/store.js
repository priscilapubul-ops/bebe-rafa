// Capa de datos. Con Firebase usa Firestore (compartido entre todos los que cargan datos).
// Con "?demo" en la dirección usa un modo de prueba guardado solo en este navegador.
import { firebaseConfig } from "./config.js";

const FB = "https://www.gstatic.com/firebasejs/13.5.0";
const DAY = 86400_000;

export const demoMode = !firebaseConfig.apiKey || new URLSearchParams(location.search).has("demo");

// Colecciones (todas empiezan con "bebe" para no mezclarse con las de Ga-Rafa).
export const C = {
  config: "bebeConfig/main",
  events: "bebeEventos",
  state: "bebeEstado",
  prefs: "bebePrefs",
  tokens: "bebeTokens",
};

function stamp(data, user, isNew) {
  const out = { ...data, updatedAt: Date.now(), updatedBy: user.email };
  if (isNew) Object.assign(out, { createdAt: Date.now(), por: data.por || user.email });
  return out;
}

// ---------- Firebase ----------
function firebaseStore() {
  let app, auth, db, fs, au;
  const ready = (async () => {
    const appMod = await import(`${FB}/firebase-app.js`);
    au = await import(`${FB}/firebase-auth.js`);
    fs = await import(`${FB}/firebase-firestore.js`);
    app = appMod.initializeApp(firebaseConfig);
    auth = au.getAuth(app);
    db = fs.initializeFirestore(app, {
      localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
    });
  })();
  const ref = (path) => fs.doc(db, ...path.split("/"));
  let user = null;

  return {
    get user() { return user; },

    // cb(user, config, error). config null = todavía no se configuró el bebé.
    async onUser(cb) {
      await ready;
      au.onAuthStateChanged(auth, async (u) => {
        if (!u) {
          user = null;
          return cb(null);
        }
        user = { email: u.email.toLowerCase(), name: (u.displayName || "").split(" ")[0] || u.email, photo: u.photoURL };
        try {
          const d = await fs.getDoc(ref(C.config));
          cb(user, d.exists() ? d.data() : null);
        } catch (err) {
          if (err.code === "permission-denied") {
            const email = user.email;
            await au.signOut(auth);
            return cb(null, null, `La cuenta ${email} todavía no tiene acceso. Pedile a Priscila que la agregue en Ajustes → Quiénes cargan datos.`);
          }
          console.warn("Sin conexión al leer la configuración", err);
          cb(user, null);
        }
      });
    },

    async signIn() {
      await ready;
      const provider = new au.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      await au.signInWithPopup(auth, provider);
    },

    async signOut() {
      await ready;
      await au.signOut(auth);
    },

    // Eventos de los últimos `days` días, en vivo.
    subscribeEvents(days, cb) {
      let unsub = () => {};
      ready.then(() => {
        const q = fs.query(fs.collection(db, C.events), fs.where("inicio", ">=", Date.now() - days * DAY), fs.orderBy("inicio"));
        unsub = fs.onSnapshot(q, (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
          (err) => console.error("Error leyendo registros", err));
      });
      return () => unsub();
    },

    // Todos los registros con alguno de estos alérgenos, desde el primero, en vivo.
    // Son pocos (solo las veces que comió un alérgeno), así que no gasta la cuota de lecturas.
    subscribeAllergenEvents(ids, cb) {
      let unsub = () => {};
      ready.then(() => {
        const q = fs.query(fs.collection(db, C.events), fs.where("alergenos", "array-contains-any", ids));
        unsub = fs.onSnapshot(q, (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
          (err) => console.error("Error leyendo alérgenos", err));
      });
      return () => unsub();
    },

    // Eventos entre dos fechas (para el historial viejo).
    async eventsBetween(from, to) {
      await ready;
      const q = fs.query(fs.collection(db, C.events), fs.where("inicio", ">=", from), fs.where("inicio", "<", to), fs.orderBy("inicio"));
      return (await fs.getDocs(q)).docs.map((d) => ({ id: d.id, ...d.data() }));
    },

    async saveEvent(ev) {
      await ready;
      const { id, ...data } = ev;
      if (id) {
        await fs.setDoc(fs.doc(db, C.events, id), stamp(data, user, false), { merge: true });
        return id;
      }
      return (await fs.addDoc(fs.collection(db, C.events), stamp(data, user, true))).id;
    },

    async deleteEvent(id) {
      await ready;
      await fs.deleteDoc(fs.doc(db, C.events, id));
    },

    // Importación: ids fijos, así importar dos veces el mismo archivo no duplica.
    async importEvents(list, onProgress) {
      await ready;
      for (let i = 0; i < list.length; i += 400) {
        const batch = fs.writeBatch(db);
        for (const { id, ...data } of list.slice(i, i + 400)) batch.set(fs.doc(db, C.events, id), stamp(data, user, true));
        await batch.commit();
        onProgress?.(Math.min(list.length, i + 400));
      }
    },

    subscribeDoc(path, cb) {
      let unsub = () => {};
      ready.then(() => {
        unsub = fs.onSnapshot(ref(path), (d) => cb(d.exists() ? d.data() : null), (err) => console.error("Error leyendo " + path, err));
      });
      return () => unsub();
    },

    async saveDoc(path, data) {
      await ready;
      await fs.setDoc(ref(path), { ...data, updatedAt: Date.now() }, { merge: true });
    },

    // Avisos: pide permiso, registra este dispositivo y guarda su código.
    async enablePush(vapidKey) {
      await ready;
      const ms = await import(`${FB}/firebase-messaging.js`);
      if (!(await ms.isSupported())) throw new Error("unsupported");
      const permission = await Notification.requestPermission();
      if (permission !== "granted") throw new Error("denied");
      const registration = await navigator.serviceWorker.ready;
      const token = await ms.getToken(ms.getMessaging(app), { vapidKey, serviceWorkerRegistration: registration });
      await fs.setDoc(fs.doc(db, C.tokens, token), { token, email: user.email, device: navigator.userAgent.slice(0, 120), createdAt: Date.now() });
      return token;
    },
  };
}

// ---------- Modo demo (localStorage) ----------
function demoStore() {
  const KEY = "bebe-demo";
  const load = () => ({ events: {}, docs: {}, ...JSON.parse(localStorage.getItem(KEY) || "{}") });
  const listeners = new Set();
  const save = (data) => {
    localStorage.setItem(KEY, JSON.stringify(data));
    listeners.forEach((fn) => fn(data));
  };
  const evList = (data) => Object.entries(data.events).map(([id, x]) => ({ id, ...x })).sort((a, b) => a.inicio - b.inicio);
  let user = null;
  let userCb = null;

  return {
    get user() { return user; },
    async onUser(cb) {
      userCb = cb;
      const email = localStorage.getItem(KEY + "-user");
      user = email ? { email, name: email.split("@")[0] } : null;
      cb(user, user ? load().docs[C.config] || null : null);
    },
    async signIn(email = "priscila@demo") {
      localStorage.setItem(KEY + "-user", email);
      user = { email, name: email.split("@")[0] };
      userCb?.(user, load().docs[C.config] || null);
    },
    async signOut() {
      localStorage.removeItem(KEY + "-user");
      user = null;
      userCb?.(null);
    },
    subscribeEvents(days, cb) {
      const fn = (data) => cb(evList(data).filter((e) => e.inicio >= Date.now() - days * DAY));
      listeners.add(fn);
      fn(load());
      return () => listeners.delete(fn);
    },
    subscribeAllergenEvents(ids, cb) {
      const fn = (data) => cb(evList(data).filter((e) => (e.alergenos || []).some((a) => ids.includes(a))));
      listeners.add(fn);
      fn(load());
      return () => listeners.delete(fn);
    },
    async eventsBetween(from, to) {
      return evList(load()).filter((e) => e.inicio >= from && e.inicio < to);
    },
    async saveEvent(ev) {
      const data = load();
      const { id, ...rest } = ev;
      const key = id || crypto.randomUUID();
      data.events[key] = { ...(data.events[key] || {}), ...stamp(rest, user, !id) };
      save(data);
      return key;
    },
    async deleteEvent(id) {
      const data = load();
      delete data.events[id];
      save(data);
    },
    async importEvents(list, onProgress) {
      const data = load();
      for (const { id, ...rest } of list) data.events[id] = stamp(rest, user, true);
      save(data);
      onProgress?.(list.length);
    },
    subscribeDoc(path, cb) {
      const fn = (data) => cb(data.docs[path] || null);
      listeners.add(fn);
      fn(load());
      return () => listeners.delete(fn);
    },
    async saveDoc(path, value) {
      const data = load();
      data.docs[path] = { ...(data.docs[path] || {}), ...value, updatedAt: Date.now() };
      save(data);
    },
    async enablePush() {
      throw new Error("demo");
    },
  };
}

export const store = demoMode ? demoStore() : firebaseStore();
