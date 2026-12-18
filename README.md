# Sistema Financiero y Cuotas de Asociación (`control-asociacion-web`)

Aplicación web full-stack para la administración contable de una asociación civil/gremial: emisión de cuotas ordinarias y extraordinarias, cobro en múltiples parcialidades, control de egresos operativos, corte de caja auditable por rango de fechas y portal de consulta de solo lectura para socios con control de acceso basado en roles (RBAC).

## Tecnologías Utilizadas
* **Backend:** Node.js, Express, `pg` (node-postgres), JSON Web Tokens (`jsonwebtoken`), `bcryptjs`.
* **Base de Datos:** PostgreSQL (esquema normalizado con llaves foráneas, restricciones `CHECK` y transacciones ACID `BEGIN/COMMIT/ROLLBACK`).
* **Frontend:** HTML5, CSS3 nativo (con tema Claro/Oscuro persistente y estilos `@media print` para exportación PDF) y JavaScript (Fetch API).

## Módulos Implementados
1. **Autenticación y Seguridad RBAC:** Inicio de sesión con JWT y segregación estricta entre rol `ADMIN` y rol `MIEMBRO`.
2. **Panel Administrativo (`admin.html`):**
   * **Caja y Parcialidades:** Abono parcial o total a múltiples cargos en una sola exhibición con generación de recibo (`#REC`).
   * **Cuotas y Cargos:** Generación masiva o individual de cuotas mensuales y cargos extraordinarios.
   * **Egresos Operativos:** Registro de gastos por categoría (`#EGR`) con descuento inmediato del saldo neto disponible.
   * **Corte de Caja:** Conciliación financiera por rango `[Fecha X, Fecha Y]` con saldo inicial acumulado, ingresos, egresos, flujo neto, saldo final, listado informativo de deudores del periodo y exportación a **CSV** y **PDF**.
   * **Catálogo de Miembros:** Alta, edición de datos/cuota base y activación/desactivación de socios.
3. **Portal del Socio (`socio.html`):** Vista de solo lectura con resumen personal de adeudos, desglose de cargos y recibos de pago propios.

## Instalación y Ejecución Local
1. Instalar dependencias:
   ```bash
   pnpm install