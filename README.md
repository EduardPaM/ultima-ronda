# Última Ronda

Juego de fiesta para beber en grupo, en español, para 2 a 16 personas. Siete juegos: Última carta, ruleta con escopeta, charadas, impostor, la bomba, yo nunca y quién es más probable.

## Jugar
Abre la página, toca **Cada quien con su teléfono** y crea una sala. Comparte el enlace o el QR: nadie necesita cuenta. También se puede con **Un solo teléfono**, incluso sin internet.

**Instalar como app:** en Android y computadora, botón *Instalar la app* en la portada. En iPhone, Safari > Compartir > *Agregar a inicio*.

## Cómo funciona
- `web/engine.js` tiene todas las reglas, sin red ni pantalla. El teléfono que crea la sala lo ejecuta y los demás se conectan a él.
- `web/relay.js` une los teléfonos por varios servicios públicos MQTT a la vez. Todo viaja cifrado (AES-GCM) con una clave que sale del código de la sala. Esos servicios son gratuitos y no dan garantía de disponibilidad.
- `main.go` es la versión para wifi sin internet: un solo ejecutable que sirve el juego en la red local.

## Cambiar cosas
- Palabras y preguntas: `web/content.js`
- Personajes, colores y accesorios: `web/looks.js`
- Armar la página (`docs/`): `node paginas.mjs`
- Armar los ejecutables: `./compilar.sh` (necesita Go)
- Pruebas: `node test/reglas.mjs` y `node test/sim.mjs`

Créditos de modelos, sonidos y texturas en `web/CREDITOS.txt`.

Solo para mayores de edad. Nadie está obligado a beber. Quien bebe no maneja.
