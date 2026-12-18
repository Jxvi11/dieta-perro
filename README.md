# 🐾 Dieta de Mika

Web para registrar entre dos personas las comidas y el seguimiento de Mika según la pauta de la veterinaria (GourmVet). Es una web estática alojada en **GitHub Pages**, con base de datos y usuarios en **Supabase**. Las dos cosas son gratis.

## Qué hace

- **Hoy:** muestra los ingredientes de la fase actual y registra cada toma (1, 2, 3) en gramos cocinados. El botón *Rellenar sugerido* reparte lo que falta del día entre las tomas que quedan.
- Muestra barras de progreso del total diario frente a la pauta, y calcula aproximadamente las kcal, la grasa (y su % de energía) y la proteína.
- **Seguimiento diario:** heces (de líquida a dura), moco, vómitos, apetito, peso, protector hepático y notas. Si registras heces blandas o vómitos, aparece la pauta de la dieta de rescate.
- **Historial:** últimos 30 días, con un gráfico de kcal y exportación a CSV (se abre en Excel) para enviarlo a la nutricionista.
- **Plan:** fases 1 a 5 y la fase del protector hepático. Desde aquí se cambia la fase, que se comparte entre los dos.
- **Tiempo real:** si uno registra algo, al otro le aparece al momento.

## 1. Supabase (base de datos)

1. Crea una cuenta en https://supabase.com y luego **New project** (región: Europe). Apunta la contraseña de la base de datos.
2. Abre **SQL Editor**, luego **New query**, pega todo `supabase.sql` y pulsa **Run**.
3. Ve a **Authentication › Users › Add user › Create new user** y crea los dos usuarios (tu email y el de tu pareja, cada uno con su contraseña). Marca **Auto Confirm User**.
4. En **Authentication › Sign In / Providers**, desactiva **Allow new users to sign up**. Así nadie más puede crearse una cuenta.
5. En **Project Settings › API** (o **API Keys**), copia la **Project URL** y la **anon / publishable key**.

## 2. Configurar

Edita `config.js` con esos dos valores. La clave *anon/publishable* es pública y está pensada para ir en la web: lo que protege los datos son las políticas RLS del SQL, que solo dejan leer y escribir a los usuarios con sesión iniciada. **Nunca** pongas ahí la `service_role` / secret key.

## 3. GitHub Pages

1. Crea en GitHub un repositorio llamado `dieta-perro` (puede ser público).
2. Sube los ficheros `index.html`, `styles.css`, `app.js`, `config.js` y `README.md`. El `supabase.sql` es opcional.
3. Ve a **Settings › Pages › Build and deployment**, elige **Deploy from a branch**, rama `main`, carpeta `/ (root)` y pulsa **Save**.
4. En uno o dos minutos la web estará en: `https://jxvi11.github.io/dieta-perro/`

Desde PowerShell:

```powershell
cd dieta-perro
git init
git add .
git commit -m "App dieta Mika"
git branch -M main
git remote add origin https://github.com/Jxvi11/dieta-perro.git
git push -u origin main
```

## 4. En el móvil

Abre la URL y entra con tu usuario. Después:

- **iPhone (Safari):** Compartir › *Añadir a pantalla de inicio*.
- **Android (Chrome):** menú ⋮ › *Añadir a pantalla de inicio*.

En la pestaña **Plan › Tu cuenta**, cada uno pone su nombre, que es el que aparece en los registros.

## Notas

- Los valores nutricionales son aproximados (tablas USDA, alimentos cocidos). Sirven para comparar días; la referencia sigue siendo la pauta de la veterinaria.
- Los corazones se registran en unidades (≈ 6 g cada uno).
- En el plan gratuito, Supabase pausa el proyecto tras 1 semana **sin ningún uso**. Usándolo a diario no pasa, y si ocurre se reactiva desde el panel.
- Para cambiar la pauta (nuevas fases, gramos u otros ingredientes), edita los objetos `INGREDIENTES` y `FASES` al principio de `app.js`.
