// Monta a pasta dist/ para publicar, com config.js gerado a partir de variáveis de ambiente.
// Sem dependências: só Node 18+.
//
//   API_URL         URL da DriverAppAPI, https, sem barra no fim. Vazio: a página abre com o aviso
//                   "indisponível" e não chama nenhuma API (útil enquanto o backend não está publicado).
//   CLIENT_ID       public_client_id do tenant RecarPlug (header X-Client-Id).
//   SUPPORT_URL     link do atendimento (opcional).
//   SUPPORT_LABEL   texto desse link (opcional).
//   PRIVACY_URL     link da política de privacidade (opcional).
//
// Uso: API_URL=https://api.exemplo.com CLIENT_ID=recarplug node scripts/build.mjs
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist');

// Na pipeline, uma variável que não existe no grupo chega como o texto literal "$(NOME)": vale vazio.
const env = (name) => {
  const v = (process.env[name] ?? '').trim();
  return /^\$\(.+\)$/.test(v) ? '' : v;
};
const fail = (msg) => {
  console.error(`build: ${msg}`);
  process.exit(1);
};

const apiUrl = env('API_URL').replace(/\/+$/, '');
const clientId = env('CLIENT_ID');
const supportUrl = env('SUPPORT_URL');
const supportLabel = env('SUPPORT_LABEL') || 'Fale com o atendimento';
const privacyUrl = env('PRIVACY_URL');

// Só https fora da máquina local: a página trafega celular e código de SMS.
function checkUrl(name, value) {
  if (!value) return null;
  let u;
  try {
    u = new URL(value);
  } catch {
    fail(`${name} não é uma URL válida: ${value}`);
  }
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) fail(`${name} precisa ser https: ${value}`);
  return u;
}

const api = checkUrl('API_URL', apiUrl);
checkUrl('SUPPORT_URL', supportUrl);
checkUrl('PRIVACY_URL', privacyUrl);
if (api && !clientId) fail('CLIENT_ID é obrigatório quando API_URL está preenchida');

rmSync(out, { recursive: true, force: true });
mkdirSync(out);

for (const f of ['app.js', 'styles.css', 'icone.png', 'favicon.png', 'staticwebapp.config.json']) {
  copyFileSync(join(root, f), join(out, f));
}

// CSP: a página só pode chamar a origem da API. Sem API, não chama nada.
const connectSrc = api ? api.origin : "'none'";
const html = readFileSync(join(root, 'index.html'), 'utf8');
const patched = html.replace(/(content="[^"]*?)connect-src [^;"]+/, `$1connect-src ${connectSrc}`);
if (patched === html) fail('não achei connect-src no CSP do index.html');
writeFileSync(join(out, 'index.html'), patched);

const config = { apiUrl, clientId, supportUrl, supportLabel, privacyUrl };
writeFileSync(
  join(out, 'config.js'),
  `// Gerado por scripts/build.mjs. Não edite: mude as variáveis da pipeline.\nwindow.EXCLUIR_CONTA_CONFIG = ${JSON.stringify(config, null, 2)};\n`,
);

console.log(`build: dist/ pronto · API ${apiUrl || '(vazia: página em modo indisponível)'} · connect-src ${connectSrc}`);
