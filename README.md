# plugg

Telas de uma plataforma de recarga de veículos elétricos: aplicativos e portais web. Este repositório tem só os front-ends. As APIs e o banco de dados não estão aqui.

| Pasta | O que é | Tecnologia |
| --- | --- | --- |
| `DriverAppMobile` | App do motorista: mapa, recarga por QR code, carteira, histórico e recibo | React Native (Expo), TypeScript |
| `ManagementApp` | App de gestão: conectores ao vivo, alertas, comandos e estorno | React Native (Expo), TypeScript |
| `ManagementWeb` | Portal de gestão: estações, tarifas, sessões, extrato e relatórios | Next.js, TypeScript |
| `BackOfficeManagementWeb` | Portal interno: clientes, motoristas, chamados e financeiro | Next.js, TypeScript |
| `DeleteAccountWeb` | Página de exclusão de conta | HTML, CSS e JavaScript |

## Rodar

Requer Node 22 ou mais novo.

O `ManagementApp` é o mais fácil de ver: roda com dados simulados, sem API. Na tela de entrada há atalhos para as contas de demonstração.

```bash
cd ManagementApp
npm install
npx expo start --web
```

Os outros projetos abrem, mas dependem das APIs para carregar dados. Nos portais web:

```bash
cd ManagementWeb   # ou BackOfficeManagementWeb
npm install
cp apps/web/.env.example apps/web/.env.local
npm run dev
```
