# Ops Jocoso

Consola interna Angular para administrar productos, variantes, stock, pedidos, usuarios, etiquetas, envios y la integracion con MercadoLibre.

## Stack

- Angular 19
- TypeScript 5.7
- RxJS 7
- SCSS
- Nginx para servir el build en produccion

## Desarrollo

```bash
pnpm install
pnpm start
```

La consola espera el backend configurado en los archivos de environment. Los roles operativos son `ADMIN` y `SUPPORT`; las acciones de mayor impacto requieren `ADMIN`.

## Build y pruebas

```bash
pnpm build
pnpm test
```

## MercadoLibre

Desde el detalle de un producto se puede:

- Vincular la primera publicación ML.
- Agregar publicaciones adicionales al mismo producto con **Agregar publicación**.
- Mapear cada publicación y sus variaciones a variantes locales.
- Desvincular todas las publicaciones con **Desvincular todas**.

No se debe desvincular la publicación existente para agregar otra. El backend conserva los aliases y publica el stock local a todas las publicaciones asociadas.

## Despliegue

Ops se despliega como aplicación Angular estática detrás de Nginx. El backend se despliega por separado; sus instrucciones viven en `backend-jocoso/docs/DEPLOYMENT.md`.
