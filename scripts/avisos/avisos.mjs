// Aviso "faltan X min para la posible próxima siesta". Lo corre GitHub Actions cada 5 minutos
// (.github/workflows/avisos.yml). La app guarda la próxima siesta prevista en bebeEstado/prediccion,
// así este script lee pocos documentos (y no se pasa de la cuota gratuita de Firebase).
// Necesita el secreto FIREBASE_SERVICE_ACCOUNT con la clave de la cuenta de servicio de Firebase.
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { alertDue } from "../../js/predict.js";
import { timeZone } from "../../js/config.js";

const APP_URL = "https://priscilapubul-ops.github.io/bebe-rafa/#/inicio";
const test = process.argv.includes("--test"); // manda un aviso de prueba a todos

if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
  console.error("Falta el secreto FIREBASE_SERVICE_ACCOUNT.");
  process.exit(1);
}
initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = getFirestore();
const now = Date.now();
const hhmm = (ms) => new Intl.DateTimeFormat("es-AR", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false }).format(ms);

const pred = (await db.doc("bebeEstado/prediccion").get()).data();
const name = pred?.nombre || "Bebé";

// Quién quiere aviso y cuántos minutos antes.
const prefs = (await db.collection("bebePrefs").get()).docs.map((d) => ({ email: d.id, ...d.data() })).filter((p) => p.siesta || test);
if (!prefs.length) {
  console.log("Nadie tiene el aviso activado.");
  process.exit(0);
}
const sentRef = db.doc("bebeEstado/avisos");
const sent = (await sentRef.get()).data() || {};
const due = prefs.filter((p) => test || alertDue(pred, p.minutos ?? 15, now, sent[p.email] ?? null));
if (!due.length) {
  console.log(pred?.start ? `Próximo sueño previsto: ${hhmm(pred.start)}. Nada que avisar todavía.` : "Sin predicción (dormido o sin datos).");
  process.exit(0);
}

const tokens = (await db.collection("bebeTokens").get()).docs.map((d) => ({ ref: d.ref, ...d.data() }));
const what = pred?.kind === "noche" ? "hora de dormir" : `${pred?.number}.ª siesta`;
let count = 0;
const update = {};
for (const p of due) {
  const mins = pred?.start ? Math.max(0, Math.round((pred.start - now) / 60_000)) : 0;
  const body = test
    ? "Aviso de prueba: así te van a llegar."
    : mins > 0
      ? `Faltan ${mins} min para la posible ${what} (${hhmm(pred.start)})`
      : `Ya sería hora de la ${pred.kind === "noche" ? "noche" : what} (${hhmm(pred.start)})`;
  for (const t of tokens.filter((x) => x.email === p.email)) {
    try {
      await getMessaging().send({
        token: t.token,
        data: { title: `${name} 😴`, body, url: APP_URL, tag: `siesta-${pred?.start || "test"}` },
        webpush: { headers: { Urgency: "high", TTL: "1800" } },
      });
      count++;
    } catch (err) {
      console.warn(`No se pudo enviar a ${p.email}: ${err.code}`);
      if (["messaging/registration-token-not-registered", "messaging/invalid-argument"].includes(err.code)) await t.ref.delete();
    }
  }
  if (!test) update[p.email] = pred.start;
}
if (Object.keys(update).length) await sentRef.set(update, { merge: true });
console.log(`${count} aviso(s) enviado(s) a ${due.length} persona(s).`);
