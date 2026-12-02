#!/bin/sh
# Pone una contraseña nueva a un usuario de la app (Supabase Auth) sin correo: Auth no tiene SMTP, así que
# «¿Has olvidado tu contraseña?» no llega. La contraseña se escribe oculta y viaja por SSH a la API del NAS, que la
# cambia con su service_role; no se guarda en ningún fichero ni sale en pantalla.
#
# Uso:  sh infra/nas/cambiar-contrasena.sh enric@demo.com
set -e

EMAIL=${1:?Uso: sh infra/nas/cambiar-contrasena.sh <correo>}
NAS=${NAS:-Enric@192.168.2.8}
SSH_KEY=${SSH_KEY:-$HOME/.ssh/id_ed25519_enricgd}

printf 'Contraseña nueva para %s (mínimo 8 caracteres): ' "$EMAIL"
stty -echo; read -r PASS1; stty echo; echo
printf 'Repítela: '
stty -echo; read -r PASS2; stty echo; echo
[ "$PASS1" = "$PASS2" ] || { echo 'No coinciden.'; exit 1; }
[ ${#PASS1} -ge 8 ] || { echo 'Demasiado corta.'; exit 1; }

# Correo y contraseña van por stdin (no en la línea de comandos, que se ve en la lista de procesos).
printf '%s\n%s\n' "$EMAIL" "$PASS1" | ssh -q -i "$SSH_KEY" "$NAS" "sudo -n docker exec -i tramitnow-api-1 node -e '
const lines = require(\"fs\").readFileSync(0, \"utf8\").split(\"\\n\");
const [email, password] = [lines[0].trim().toLowerCase(), lines[1]];
const base = process.env.AUTH_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const h = { apikey: key, Authorization: \"Bearer \" + key, \"Content-Type\": \"application/json\" };
(async () => {
  for (let page = 1; page < 50; page++) {
    const r = await fetch(base + \"/admin/users?page=\" + page + \"&per_page=200\", { headers: h });
    if (!r.ok) throw new Error(\"Auth respondió \" + r.status);
    const users = (await r.json()).users || [];
    const u = users.find((x) => (x.email || \"\").toLowerCase() === email);
    if (u) {
      const p = await fetch(base + \"/admin/users/\" + u.id, { method: \"PUT\", headers: h, body: JSON.stringify({ password }) });
      if (!p.ok) throw new Error(\"No se ha podido cambiar (\" + p.status + \"): \" + (await p.text()).slice(0, 200));
      console.log(\"Contraseña cambiada para \" + email);
      return;
    }
    if (users.length < 200) break;
  }
  console.log(\"No existe ningún usuario con ese correo\");
  process.exit(1);
})().catch((e) => { console.error(e.message); process.exit(1); });
'"
