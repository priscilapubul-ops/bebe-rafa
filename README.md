# Diario del bebé

App instalable (PWA) para seguir al bebé entre varias personas: sueño, teta (lado y duración), mamadera, sólidos, pis, caca, vómito y baño, con predicción de la próxima siesta y avisos. Reemplaza a Erby. Gratis: GitHub Pages + Firebase (plan gratuito) + GitHub Actions.

## Qué hace

- **Inicio:** predicción de la próxima siesta (o de la hora de dormir) con la barra del día, cronómetro de teta y de sueño, botones de un toque para cada registro (con "Deshacer" y "Editar"), totales de hoy y últimos registros.
- **Historial:** todos los registros por día, con filtro por tipo. Se puede corregir o borrar cualquiera.
- **Alérgenos:** los 9 habituales (leche de vaca, huevo, maní, frutos secos, trigo/gluten, soja, pescado, mariscos, sésamo) con su estado: no probado, probando, incorporado (3 veces sin reacción) o con reacción. Cada vez que come uno se guarda como Sólidos, con cantidad, forma y, si hubo, la reacción. Se ofrecen de a uno hasta estar incorporados; una reacción lo deja en pausa hasta que alguien lo saque a mano. Lógica en `js/allergens.js`.
- **Sueño:** la referencia para la edad, lo que usa para predecir y los últimos 7 días.
- **Ajustes:** datos del bebé, avisos de cada persona, quiénes cargan datos e importación desde Erby.

## Cómo predice (sin IA)

1. Parte de la tabla estándar por mes de vida (`js/sleep-table.js`): cantidad de siestas, ventanas de vigilia y horas de sueño.
2. Mira los últimos 14 días y calcula la mediana real de cada ventana (1.ª del día, 2.ª…, la anterior a la noche), de la cantidad de siestas y de lo que duran.
3. Mezcla las dos: con pocos días pesa la tabla, con más días pesa lo que hace el bebé, sin salirse demasiado del rango de la tabla.

Todo está en `js/predict.js` y tiene pruebas en `tests/`.

## Cómo está armada

Sin compilación: HTML, CSS y JavaScript que se publican tal cual.

| Archivo | Qué hace |
| --- | --- |
| `index.html`, `css/app.css` | Estructura y estilo |
| `js/app.js` | Pantallas |
| `js/store.js` | Datos (Firebase, o modo demo con `?demo`) |
| `js/predict.js`, `js/sleep-table.js` | Predicción y tabla por edad |
| `js/allergens.js` | Alérgenos: estados y regla de ofrecerlos de a uno |
| `js/importer.js` | Importar el Excel de Erby |
| `js/config.js` | Datos de Firebase (los mismos de Ga-Rafa) |
| `firestore.rules` | Reglas de seguridad (hogar + bebé) |
| `scripts/avisos/`, `.github/workflows/avisos.yml` | Aviso antes de la siesta, cada 5 minutos |

Usa el **mismo proyecto de Firebase que Ga-Rafa**, con colecciones propias (`bebeConfig`, `bebeEventos`, `bebeEstado`, `bebePrefs`, `bebeTokens`). Así el ingreso con Google y los avisos ya están configurados.

## Puesta en marcha

1. **Repositorio público** `bebe-rafa` en GitHub con este código, y GitHub Pages activado (Settings → Pages → rama `main`, carpeta `/`).
2. **Reglas de Firebase:** Firebase → Firestore Database → Reglas. Dejá tu función `isFamily()` como está (con los dos Gmail reales) y sumá las partes del bebé de `firestore.rules` (`isBabyCarer`, `canBaby` y los `match /bebe…`). Publicar.
3. **Avisos:** en el repo, Settings → Secrets and variables → Actions → New repository secret, nombre `FIREBASE_SERVICE_ACCOUNT`, con el mismo JSON de cuenta de servicio que usa Ga-Rafa (o uno nuevo: Firebase → Configuración del proyecto → Cuentas de servicio → Generar nueva clave privada).
4. Abrir `https://priscilapubul-ops.github.io/bebe-rafa/`, entrar con Google y completar los datos del bebé.
5. En **Ajustes → Quiénes cargan datos**, agregar a la niñera con su Gmail. Cada persona activa sus avisos en **Ajustes → Mis avisos**.
6. Instalar: en Chrome (Android o PC), menú ⋮ → **Instalar app**.

El dominio `priscilapubul-ops.github.io` ya está autorizado en Firebase por Ga-Rafa, así que no hace falta agregarlo.

## Pruebas

```
npm test
```

Para probarla sin tocar datos reales: `python3 -m http.server 8080` y abrir `http://localhost:8080/?demo`.
