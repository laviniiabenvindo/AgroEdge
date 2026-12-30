# 🌱 agroedge - Offline-First Field Sync & Edge AI

O **AgroEdge** é uma aplicação Full-Stack desenvolvida com foco no agronegócio, projetada para resolver um dos maiores desafios do trabalho em campo: a **falta de conectividade**.

Através de uma arquitetura *Offline-First* (PWA) aliada a *Edge AI* (Inteligência Artificial na Borda), o sistema permite que agrônomos utilizem a câmera do celular para diagnosticar doenças em folhas de tomateiro (**Mancha Bacteriana**, **Pinta Preta**, **Requeima** ou **Folha Saudável**) diretamente no dispositivo. Todos os registros são armazenados localmente com geolocalização e sincronizados em lote com o servidor assim que a conexão é restabelecida.

O modelo foi treinado para folhas de tomateiro. Previsões abaixo de 70% de confiança são apresentadas como não identificadas e não são salvas; esse é um valor inicial a calibrar com testes. Configure `NEXT_PUBLIC_MINIMUM_CONFIDENCE` entre `0` e `1` para ajustar o limite no frontend. O corte não substitui uma classe “não reconhecido”; essa opção deve ser avaliada em um próximo treino do modelo.

---

## 🌐 Ambiente de Produção

- **Aplicação Web (Vercel):** https://agroedgesync.vercel.app
- **API REST (Render):** https://agroedge-8ixm.onrender.com/api/
- **Painel Administrativo (Django Admin):** https://agroedge-8ixm.onrender.com/admin/

> **Nota sobre o servidor:** O backend está hospedado no plano gratuito do Render e entra em hibernação após 15 minutos de inatividade. Na primeira sincronização após um período sem uso, a requisição inicial pode levar cerca de 50 segundos até a instância reiniciar.

### Supabase Storage

As imagens das detecções são enviadas pelo backend para o bucket público `detections`. Configure `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` no ambiente do backend (por exemplo, nas variáveis de ambiente do serviço no Render). A chave `service_role` deve permanecer somente no backend; nunca a configure no frontend. Para execução local com Docker Compose, configure essas variáveis no `.env` da raiz com base em `.env.example`.

Se o upload falhar ou essas variáveis não estiverem configuradas, a sincronização retorna erro e mantém os registros pendentes no dispositivo para uma nova tentativa, em vez de marcá-los como sincronizados.


---

## 🚀 Arquitetura e Fluxo de Dados

A arquitetura foi desenhada para garantir **idempotência** e **consistência de dados**, utilizando UUIDs para evitar duplicidade durante flutuações de rede:

1. **Captura e Geolocalização (Edge):** O PWA acessa a câmera traseira (`getUserMedia`) e captura as coordenadas GPS do dispositivo (arredondadas em 6 casas decimais).
2. **Inferência Local (Edge AI):** O *frame* capturado é processado no navegador pelo **TensorFlow.js** (`GraphModel`), com aceleração via WebGL e *fallback* automático para CPU, classificando a folha e calculando o percentual de confiança sem depender de internet.
3. **Armazenamento Local (IndexedDB):** O diagnóstico, o timestamp, as coordenadas e o UUID único são salvos na fila persistente do navegador via **IndexedDB**.
4. **Roteamento e Sincronização (Batch Sync):** Ao recuperar o sinal (ou acionar a sincronização manual), o frontend dispara os itens pendentes via rotas relativas (`/api/sync/`), roteadas pelo proxy reverso **Caddy**.
5. **Persistência (Backend):** A API em Django REST Framework valida o lote de forma atômica, retorna respostas *Multi-Status (HTTP 207)* e persiste os registros no **PostgreSQL**.

---

## 🛠️ Tecnologias Utilizadas  

### Frontend (PWA & Edge AI)
- **Framework:** Next.js (App Router) / React
- **Linguagem:** TypeScript
- **Estilização:** Tailwind CSS (interface de alto contraste para uso em campo)
- **Armazenamento Offline:** IndexedDB (via `idb`)
- **Machine Learning:** `@tensorflow/tfjs` (`GraphModel` com fallback WebGL → CPU)
- **APIs Nativas:** HTML5 MediaDevices (`getUserMedia`) e Geolocation API

### Backend (API RESTful)
- **Framework:** Python / Django / Django REST Framework (DRF)
- **Servidor WSGI & Estáticos:** Gunicorn + WhiteNoise
- **Banco de Dados:** PostgreSQL (Neon em produção com `sslmode=require`)
- **Segurança & CORS:** `django-cors-headers`, `ALLOWED_HOSTS` e `CSRF_TRUSTED_ORIGINS` configuráveis via ambiente
- **Design Pattern:** Endpoints preparados para *Multi-Status (HTTP 207)* em operações em lote

### Nuvem, Conteinerização & Proxy
- **Deploy em Produção:** Vercel (Frontend), Render (Backend API & Admin) e Neon (PostgreSQL gerenciado)
- **Ambiente Local:** Docker & Docker Compose (`db`, `backend`, `frontend`, `caddy`)
- **Proxy Reverso Local:** Caddy (unificando rotas `/api/*`, `/admin/*` e frontend na mesma origem)

---

## 💻 Como rodar o projeto localmente

### 1. Executando com Docker Compose (Recomendado)

Na raiz do repositório, configure o arquivo `.env` com as variáveis do banco e da aplicação:

```env
POSTGRES_DB=agroedge
POSTGRES_USER=agroedge_user
POSTGRES_PASSWORD=sua_senha_segura
ALLOWED_HOSTS=localhost,127.0.0.1,.trycloudflare.com
CSRF_TRUSTED_ORIGINS=http://localhost,https://*.trycloudflare.com
```

Em seguida, suba os quatro serviços (`db`, `backend`, `frontend` e `caddy`):

```bash
docker compose up --build -d
```

- **Aplicação Web (via Caddy):** `http://localhost`
- **Painel Administrativo Django:** `http://localhost/admin/`

> **Nota:** Sempre que alterar variáveis `NEXT_PUBLIC_*` ou código do frontend, reconstrua o contêiner com `docker compose up --build -d frontend`.

### 2. Testando no Celular via HTTPS (Cloudflare Tunnel)

Como os navegadores móveis exigem contexto seguro (**HTTPS**) para liberar o acesso à câmera e ao GPS, utilize o Cloudflare Quick Tunnel apontando para a porta `80` do Caddy:

```bash
npx --yes cloudflared tunnel --url http://localhost:80
```

Abra a URL `https://...trycloudflare.com` exibida no terminal diretamente no navegador do smartphone. Como o tráfego passa pelo Caddy, tanto a interface quanto as rotas `/api/*` funcionam na mesma origem HTTPS.

### 3. Executando sem Docker (Desenvolvimento Isolado)

#### Backend (Django)
```bash
cd backend
python -m venv venv
source venv/bin/activate  # No Windows: venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

#### Frontend (Next.js)
Em outro terminal, na raiz do projeto:
```bash
cd frontend
echo "NEXT_PUBLIC_API_URL=http://127.0.0.1:8000" > .env.local
yarn install
yarn dev
```

---

## 🗺️ Roadmap

- [x] Estruturação do Monorepo e API de Sync em lote (HTTP 207) no Django.
- [x] Configuração do IndexedDB e fila Offline-First no Next.js.
- [x] Integração nativa de Câmera (`getUserMedia`) com suporte mobile e prevenção de *Hydration Mismatch*.
- [x] **Pipeline de Edge AI:** Carregamento do `GraphModel` com TensorFlow.js e fallback automático WebGL → CPU.
- [x] **Artefatos do Modelo:** Disponibilização do `model.json` e shards binários em `frontend/public/model/`.
- [x] **Geolocalização:** Captura de latitude e longitude com precisão de 6 casas decimais.
- [x] **Conteinerização & Proxy Reverso:** Orquestração de PostgreSQL, Gunicorn, Next.js e Caddy via Docker Compose.
- [x] **Deploy em Nuvem:** Publicação do ambiente de produção com HTTPS gerenciado.

---
*Desenvolvido como prova de conceito (MVP) para soluções híbridas no Agronegócio.*