# DX Server 3.1.2: HTTPS

`--ssl` sirve su proyecto con HTTPS, con un certificado que DX Server genera por usted o con el suyo:

```bash
npx dx-server-js --ssl
```

Abre `https://localhost:8443` con un certificado generado por `mkcert`. El navegador muestra una advertencia hasta que usted confíe en la autoridad de certificación local.

## Quitar la advertencia del navegador

Agregue `dx-server/self-signed-certificates/ca.crt` a las autoridades de confianza de su sistema o navegador. Se hace una sola vez: la autoridad se reutiliza cuando se renueva el certificado.

> ⚠️ **Advertencia:** mantenga en privado `ca.key`, que está en la misma carpeta. Quien la tenga puede crear certificados en los que su navegador confía. La carpeta tiene un `.gitignore`, y en Linux y macOS solo su usuario puede leer las claves.

## Nombres del certificado

Cubre `localhost`, `127.0.0.1` y `::1`. Cuando se puede acceder al servidor desde su red (`--network 0.0.0.0`, o `--prod`), también cubre el nombre y las direcciones de su equipo, así que un teléfono puede usar HTTPS una vez que confía en `ca.crt`.

El certificado se genera de nuevo cuando le queda menos de una semana de validez, o cuando no cubre los nombres y direcciones actuales. Solo se crea una autoridad nueva, con una advertencia, cuando la anterior no existe, no es válida o vence en menos de 30 días.

## Usar su propio certificado

```bash
npx dx-server-js --prod --ssl --cert ./fullchain.crt --key ./private.key
```

Se necesitan los dos archivos. Si falta uno o no se corresponden, el servidor termina con el código `1` antes de tocar el puerto: nunca usa en su lugar un certificado generado. Estos archivos nunca se sirven, aunque estén dentro de la carpeta pública.
