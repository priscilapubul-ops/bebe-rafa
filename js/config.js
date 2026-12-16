// Configuración de la app del bebé. Usa el mismo proyecto de Firebase que Ga-Rafa
// (los datos del bebé van en colecciones propias, que empiezan con "bebe").
// Nada de esto es secreto: Firebase protege los datos con las reglas (firestore.rules).

export const firebaseConfig = {
  apiKey: "AIzaSyDB1uTeq_ADZ_gLZVQ60xbBlWxiuNGVbKg",
  authDomain: "ga-rafa.firebaseapp.com",
  projectId: "ga-rafa",
  storageBucket: "ga-rafa.firebasestorage.app",
  messagingSenderId: "383401834251",
  appId: "1:383401834251:web:cc5cd8da96f553ddcfd40e",
};

// Avisos: clave pública de "Certificados push web" (Firebase → Configuración → Cloud Messaging).
export const pushConfig = {
  vapidKey: "BDdvb4cw1Fl4-eMop6Aie-aP7oDi8BmZwIwOPsa0ozsMb15CqUvpQdhr8_ABn9KppcryHgtrRzXmMZHzkbfFbS8",
};

// El nombre y la fecha de nacimiento se cargan la primera vez en la app y se guardan en Firebase
// (este archivo es público, así que no van acá).
export const defaults = { nombre: "", nacimiento: "" };

export const timeZone = "America/Argentina/Buenos_Aires";
