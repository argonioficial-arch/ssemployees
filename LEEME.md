# Sintaxis Studio · Gestión

## 1. Instalar la app
Ejecuta `Instalar-SintaxisStudio.exe`. No está firmado digitalmente: Windows SmartScreen puede
mostrar un aviso ("Más información" > "Ejecutar de todas formas"). Necesita Edge o Chrome e internet.
Se desinstala desde Configuración > Aplicaciones.

Entra con el email y la contraseña del administrador actual de Radio RP (es el propietario).
Compañeros: "Crear cuenta", confirmar email, y tú los añades en "Equipo".

## 2. Subir la web
Sustituye tu tienda por `tienda.html` y sube `seguimiento.html` a la misma carpeta (guarda copia de la anterior).
- Si usas WEBHOOK o cambiaste el HTML después de enviármelo, aplica esos cambios en la nueva versión.
- Actualiza la política de privacidad: ahora hay cuentas de cliente y se guardan pedidos en Supabase.

## 3. Supabase (proyecto Radio RP)
- Edge Functions > Secrets: `PAYPAL_EMAIL` = el mismo email de cobro que usa la tienda.
  No he podido comprobar si ya está puesto. Sin él los pagos no se registran.
- Authentication > URL Configuration: pon la dirección de `seguimiento.html` como Site URL o permitida,
  para los enlaces de confirmación. Ojo: Radio RP comparte esta configuración; no cambies la Site URL si ya la usa.
- Comprueba que el registro por email y la confirmación de email estén activados.
  El envío de correos incluido en Supabase está muy limitado; para clientes reales conviene un SMTP propio.

## Pagos de la tienda
PayPal avisa a la función `studio-paypal-ipn`, que verifica el aviso antes de registrarlo.
Solo se guardan las compras del carrito (Radio RP). Los servicios siguen siendo solicitudes de
presupuesto por correo o Discord: créalos en la app. Si el importe no coincide con el catálogo,
el pedido sale como "REVISAR". Comprueba cada venta en tu cuenta de PayPal hasta haber validado el flujo.

## SSMobile (módulo comercial)
Nueva sección «SSMobile» en el menú: Nuevo presupuesto, Historial y Tarifas (solo propietarios).
- Las tarifas se cargan solas la primera vez que un propietario abre la sección y se editan desde «Tarifas».
  «Restaurar tarifas predeterminadas» devuelve las tarifas de fábrica a sus valores y recrea las borradas; las propias se conservan.
- Cada presupuesto guarda el nombre y precio de lo elegido: cambiar tarifas después no altera los ya guardados.
- Un paquete incluye la licencia y sus apps. En ADVANCED se incluyen las 3 apps de mayor precio entre las elegidas; las demás se cobran.
- Solo hay un descuento activo a la vez. El IVA no se aplica salvo que lo actives.
- El PDF se genera con «Vista PDF» o «PDF» en el historial: en el diálogo de impresión elige «Guardar como PDF».
- Base de datos: `db/studio_003_ssmobile.sql` (ya aplicada en el proyecto Radio RP).

## Pendiente
Recuperar contraseña desde la app o la web (por ahora, se gestiona desde Supabase).

## Recompilar
`sh build.sh` (Go 1.24 y Python con Pillow). Web: `python3 web/build.py tienda_original.html`.
