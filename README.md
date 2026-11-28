# 🌱 AgroEdge MVP - Offline-First Field Sync & Edge AI

O **AgroEdge** é uma aplicação Full-Stack desenvolvida com foco no agronegócio, projetada para resolver um dos maiores desafios do trabalho em campo: a **falta de conectividade**. 

Através de uma arquitetura *Offline-First* (PWA) aliada a *Edge AI* (Inteligência Artificial na Borda), o sistema permite que agrônomos utilizem a câmera do celular para detectar pragas em folhas através de visão computacional. Todos os dados e predições são salvos localmente e sincronizados em lote com a nuvem assim que a conexão com a internet é restabelecida.

---

## 🚀 Arquitetura e Fluxo de Dados

A arquitetura foi desenhada para garantir **idempotência** e **consistência de dados**, utilizando UUIDs para evitar duplicidade durante flutuações de rede.

1. **Captura (Edge):** O PWA acessa a câmera do dispositivo nativamente (HTML5).
2. **Inferência (Edge AI):** O *frame* capturado é processado localmente na GPU do celular pelo **TensorFlow.js**, classificando a praga e gerando um índice de confiança (sem necessidade de internet).
3. **Armazenamento Local:** O resultado da análise, juntamente com os metadados (timestamp, coordenadas) e a imagem em Base64, é armazenado no banco nativo do navegador (**IndexedDB**).
4. **Sincronização (Batch Sync):** Quando o dispositivo recupera o sinal, o PWA varre a fila do IndexedDB e dispara um lote (POST) para o servidor.
5. **Persistência (Cloud):** O backend recebe o lote, valida as transações de forma atômica e atualiza o banco relacional usando `update_or_create`.

---

## 🛠️ Tecnologias Utilizadas

### Frontend (Aplicação Web PWA)
*   **Framework:** Next.js (App Router) / React
*   **Linguagem:** TypeScript
*   **Estilização:** Tailwind CSS (Paleta tática escura p/ contraste em campo)
*   **Armazenamento Offline:** IndexedDB (via pacote `idb`)
*   **Machine Learning:** `@tensorflow/tfjs` (Edge Inference)
*   **APIs Nativas:** HTML5 Camera (`getUserMedia`), Canvas API

### Backend (API RESTful)
*   **Framework:** Python / Django / Django REST Framework (DRF)
*   **Banco de Dados:** PostgreSQL (SQLite para ambiente de dev local)
*   **Segurança:** CORS configurado (`django-cors-headers`)
*   **Design Pattern:** Views preparadas para *Multi-Status (HTTP 207)* em operações em lote.

---

## 💻 Como rodar o projeto localmente

### 1. Configurando o Backend (Django)
```bash
# Entre na pasta do backend
cd backend

# Crie e ative o ambiente virtual
python -m venv venv
source venv/bin/activate  # No Windows: venv\Scripts\activate

# Instale as dependências
pip install -r requirements.txt

# Rode as migrações e inicie o servidor (Porta 8000)
python manage.py migrate
python manage.py runserver
```

### 2. Configurando o Frontend (Next.js)
Abra um novo terminal na raiz do projeto.
```bash
# Entre na pasta do frontend
cd frontend

# Crie o arquivo de variáveis de ambiente
echo "NEXT_PUBLIC_API_URL=http://127.0.0.1:8000/api/sync/" > .env.local

# Instale as dependências via Yarn (modo node-modules ativado)
yarn install

# Inicie o servidor de desenvolvimento (Porta 3000)
yarn dev
```

### 3. Testando no Celular (Opcional, via Ngrok)
Como as APIs de câmera exigem um contexto seguro (HTTPS), utilize o Ngrok para gerar um túnel se quiser testar pelo celular:
```bash
ngrok http 3000
```
*Acesse o link gerado pelo Ngrok no navegador do seu smartphone.*

### 4. Executando com Docker Compose
Na raiz do repositório, inicie os três serviços com:
```bash
docker compose up --build
```

O Compose inicia PostgreSQL, executa as migrações antes do Gunicorn e depois inicia o frontend. Configure `POSTGRES_DB`, `POSTGRES_USER` e `POSTGRES_PASSWORD` no ambiente antes de subir em produção; a URL do backend usada pelo frontend é `NEXT_PUBLIC_API_URL` e é incorporada durante o build, então alterá-la exige reconstruir o frontend.

---

## 🗺️ Próximos Passos (Roadmap)

- [x] Estruturação do Monorepo e API de Sync no Django.
- [x] Configuração do IndexedDB e roteamento Offline-First no Next.js.
- [x] Integração de Câmera nativa (HTML5) e prevenção de *Hydration Mismatch*.
- [x] **Deploy da pipeline de ML:** Carregar o GraphModel com TensorFlow.js e executar inferência durante a captura.
- [ ] **Artefato do modelo:** Disponibilizar o GraphModel (`model.json` e arquivos associados) em `frontend/public/model/`.
- [x] **Geolocalização:** Obter latitude e longitude pela API do navegador e salvá-las junto à detecção.
- [x] **Conteinerização:** Integrar Postgres, Gunicorn e frontend com Docker Compose.

---
*Desenvolvido como prova de conceito (MVP) para soluções híbridas no Agronegócio.*  