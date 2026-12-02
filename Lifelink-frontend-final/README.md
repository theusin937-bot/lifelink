# LifeLink Frontend — versão integrada

## Arquivos
- `index.html`: estrutura das telas.
- `style.css`: identidade visual responsiva.
- `script.js`: autenticação, perfil, contatos, perfil médico, SOS, mapa e histórico.

## Como executar
1. Mantenha o backend LifeLink em execução na porta `3000`.
2. Abra a pasta deste projeto no VS Code.
3. Execute `index.html` com a extensão Live Server (ou outro servidor local em `http://localhost`).
4. Entre com uma conta já cadastrada ou crie uma conta.
5. Para testar o SOS, permita o acesso à localização no navegador e confirme a solicitação.

## Rotas utilizadas
- `POST /api/auth/login`
- `POST /api/auth/register`
- `GET /api/auth/me`
- `GET/POST/PUT/DELETE /api/auth/emergency-contacts`
- `GET/PUT /api/auth/medical-profile`
- `POST /api/emergencies`
- `GET /api/emergencies`
- `GET /api/emergencies/:id/events`

## Observações importantes
- A URL da API está configurada em `script.js` como `http://localhost:3000`. Altere `API_BASE_URL` se o backend estiver em outro endereço.
- O mapa utiliza Leaflet e os tiles do OpenStreetMap por CDN, portanto precisa de internet.
- O navegador normalmente só permite geolocalização em `localhost` ou HTTPS. Não abra o HTML diretamente como `file://`.
- O SOS grava uma ocorrência no banco do projeto. Não aciona SAMU, Bombeiros, Polícia ou qualquer serviço público.
- O mapa só apresenta a localização após o navegador conceder acesso ao GPS.
- Não compartilhe o token JWT nem o arquivo `.env`.
