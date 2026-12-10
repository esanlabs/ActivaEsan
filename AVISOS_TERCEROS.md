# Dependencias

`GoogleAppsScript/JwtVendor.gs` incorpora el bundle de jsrsasign del paquete npm **jsrsasign@11.1.5**. El propio bundle se identifica como 11.1.4 (2026-08-14); se distribuye tal como figura en ese paquete, encapsulado en una función para evitar variables globales en Apps Script. Fuente: https://registry.npmjs.org/jsrsasign/-/jsrsasign-11.1.5.tgz . Proyecto: https://github.com/kjur/jsrsasign . Licencia completa: `GoogleAppsScript/LICENCIA_jsrsasign.txt` (incluye avisos de componentes). Solo se utiliza para verificar firmas JWT RS256; no se utiliza para generar claves ni firmar tokens.

La interfaz mantiene las dependencias externas de los archivos originales (Tailwind CDN, Google Identity Services, FullCalendar 6.1.10, Chart.js, ChartDataLabels, jsPDF y html2pdf). Necesita conexión a Internet; no es una aplicación sin conexión. No se actualizaron esas bibliotecas como parte de esta entrega.

Documentación consultada para la verificación de sesiones:

- https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
- https://developers.google.com/identity/openid-connect/openid-connect
- https://kjur.github.io/jsrsasign/api/symbols/KJUR.jws.JWS.html

Las claves públicas de Google se consultan en su endpoint JWKS y se almacenan temporalmente respetando `Cache-Control`, con un máximo de seis horas. La firma se verifica localmente en Apps Script; no se utiliza el endpoint de depuración tokeninfo.
