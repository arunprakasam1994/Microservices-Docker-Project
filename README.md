# Microservices Docker Project

![CI](https://github.com/arunprakasam1994/Microservices-Docker-Project/actions/workflows/ci.yml/badge.svg)

Containerizing & Orchestrating Microservices with Docker Compose — a beginner-level DevOps project demonstrating a 3-service microservices architecture running as independent, communicating containers.

## Architecture

```
Frontend (Nginx + HTML/CSS/JS)
        │
        ▼
Nginx Reverse Proxy (load balancer)
        │
        ▼
Backend API (Node.js + Express) ×N replicas
        │
        ▼
Database (MongoDB)
```

Each service runs in its own container and communicates over a Docker-managed internal network using service names as hostnames (e.g. the backend reaches the database at `database:27017`).

> **Note on ports:** the database's *host-side* port is mapped to `27018` (not the default `27017`) to avoid conflicts with any MongoDB instance already running on the host machine. This only affects access from outside Docker — internally, the backend always reaches Mongo at `database:27017`, since that's the container's own port and never changes.

## Tech Stack

| Layer      | Technology        |
|------------|--------------------|
| Frontend   | HTML / CSS / JS, served via Nginx |
| Reverse Proxy / Load Balancer | Nginx |
| Backend    | Node.js + Express  |
| Database   | MongoDB            |
| Orchestration | Docker Compose  |

## Folder Structure

```
Microservices-Docker-Project/
├── frontend/
│   ├── Dockerfile
│   ├── index.html
│   ├── style.css
│   └── script.js
├── backend/
│   ├── Dockerfile
│   ├── server.js
│   ├── package.json
│   └── routes/
│       └── items.js
├── nginx-proxy/
│   └── nginx.conf
├── docker-compose.yml
├── .env
├── .gitignore
├── .github/
│   └── workflows/
│       └── ci.yml
└── README.md
```

## docker-compose.yml (working configuration)

```yaml
services:
  frontend:
    build: ./frontend
    ports:
      - "8080:80"
    depends_on:
      - nginx-proxy

  nginx-proxy:
    image: nginx:alpine
    volumes:
      - ./nginx-proxy/nginx.conf:/etc/nginx/nginx.conf:ro
    ports:
      - "5000:80"
    depends_on:
      - backend

  backend:
    build: ./backend
    env_file:
      - .env
    depends_on:
      - database

  database:
    image: mongo:6
    ports:
      - "27018:27017"
    volumes:
      - mongo-data:/data/db

volumes:
  mongo-data:
```

> The top-level `version:` key is intentionally omitted — modern Docker Compose treats it as obsolete and ignores it.
>
> Note that `backend` no longer publishes a host port directly — only `nginx-proxy` does, on `5000`. This is required for scaling: if each backend replica tried to bind the same host port, only one could start.

## Environment Variables

Defined in `.env` and loaded into the backend container:

| Variable    | Description                          | Example                                      |
|-------------|---------------------------------------|-----------------------------------------------|
| `MONGO_URI` | MongoDB connection string             | `mongodb://database:27017/microservicesdb`    |
| `PORT`      | Port the backend Express server runs on | `5000`                                      |

> Secrets and configuration are kept out of source code and injected at runtime via `.env`.

## How to Run

1. Clone/download this project.
2. From the project root, build and start all services in the background:
   ```bash
   docker-compose up -d --build
   ```
   Running detached (`-d`) keeps the containers running even if you close the terminal.
3. Confirm all three services are running:
   ```bash
   docker-compose ps
   ```
   All of `frontend`, `backend`, and `database` should show status `Up`.
4. Once running:
   - Frontend: [http://localhost:8080](http://localhost:8080)
   - Backend health check: [http://localhost:5000/health](http://localhost:5000/health)
5. Add an item from the frontend UI, then confirm it's saved by refreshing the page.
6. Test persistence — restart the containers and confirm data survives:
   ```bash
   docker-compose restart
   ```

## Data Persistence

MongoDB data is stored in a named Docker volume (`mongo-data`), so data is not lost when containers are stopped, removed, or rebuilt.

## Service Communication

- The **frontend** calls the backend API at `http://localhost:5000/api/items` — this now hits the **Nginx reverse proxy**, not the backend directly.
- **Nginx** forwards requests to whichever `backend` container is currently available, using Docker's internal DNS resolver (`127.0.0.11`) so it always sees the current set of running replicas rather than caching a single IP at startup.
- The **backend** connects to MongoDB using the Docker Compose service name: `database:27017`.
- Docker Compose's internal DNS resolves service names automatically — no manual IP configuration needed.

## Scaling

The backend service can be scaled to multiple instances, and traffic is now genuinely load-balanced across them via the Nginx reverse proxy:

```bash
docker-compose up -d --build --scale backend=3
```

To verify load balancing is actually distributing requests (not just hitting one instance repeatedly), the backend's `/health` route returns its container hostname:

```javascript
app.get('/health', (req, res) => res.json({ status: 'backend healthy', host: require('os').hostname() }));
```

Call it a few times in a row:

```bash
curl http://localhost:5000/health
```

You should see different `host` values across calls, confirming Nginx is round-robining across the replicas.

## CI/CD Pipeline

This project uses GitHub Actions (`.github/workflows/ci.yml`) with two jobs:

**1. `build-and-test`** — runs on every push and pull request to `main`:
- Builds the backend and frontend Docker images
- Generates a CI-only `.env` file at runtime (never committed to the repo)
- Spins up the full stack with `docker compose up -d --build`
- Polls the backend `/health` endpoint until it responds, catching integration issues automatically
- Tears the stack down afterward regardless of outcome

**2. `push-images`** — runs only on successful pushes to `main`:
- Logs in to Docker Hub using repository secrets (`DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN` — a Docker Hub access token, not the account password)
- Builds and pushes both images tagged as `latest` and with the commit SHA, enabling rollback to any previous build

### Setup

To use this pipeline in your own fork:
1. Create a Docker Hub access token (Docker Hub → Account Settings → Security → New Access Token)
2. Add it to your GitHub repo under **Settings → Secrets and variables → Actions** as `DOCKERHUB_TOKEN`, and your Docker Hub username as `DOCKERHUB_USERNAME`

## Planned Enhancements

- [x] Add Nginx as a reverse proxy / load balancer in front of the backend for real scaling behavior
- [ ] Add Redis for caching
- [ ] Add Adminer for visual database inspection
- [x] Add GitHub Actions CI/CD to automate build and deployment

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `Bind for 0.0.0.0:27017 failed: port is already allocated` | Another Mongo instance (local service or another project's container) is already using 27017 on the host | Remap the database's host port in `docker-compose.yml` (e.g. `"27018:27017"`) — the internal connection string (`database:27017`) doesn't need to change |
| `getaddrinfo ENOTFOUND database` in backend logs | Backend and database aren't on the same Compose network, usually from a stale container state after a config change | Run `docker-compose down` then `docker-compose up --build` so all services are recreated together |
| Containers show `Exited` shortly after starting | The terminal running `docker-compose up --build` was closed or interrupted, which stops all containers | Use `docker-compose up -d --build` to run detached, independent of the terminal session |
| `curl: Failed to connect ... Connection refused` | The container isn't running (see above) | Check `docker-compose ps` first — if a service isn't `Up`, check `docker-compose logs <service>` for the real error |
| `mapping key "ports" already defined` | Leftover duplicate key in `docker-compose.yml` after manual edits | Rewrite the affected service block cleanly, or copy the known-working config above |
| `authentication required - incorrect username or password` when pulling a public image (e.g. `nginx:alpine`) | Stale/bad cached Docker login credentials, unrelated to the image itself | Run `docker logout` then retry the pull/build |
| `502 Bad Gateway` from Nginx | No backend container is reachable — either it crashed, or Nginx cached a stale IP for the `backend` service | Check `docker-compose ps` and `docker-compose logs backend` first; if backend is healthy but 502 persists, add `resolver 127.0.0.11 valid=10s;` to `nginx.conf` so Nginx re-resolves Docker's internal DNS instead of caching one IP at startup |
| Load-balanced requests always return the same backend hostname | Nginx's default `upstream` block resolves the backend hostname once at config load and never refreshes it | Use `resolver 127.0.0.11 valid=10s;` plus a `set $backend_upstream http://backend:5000; proxy_pass $backend_upstream;` pattern instead of a static `upstream {}` block, forcing per-request DNS resolution |

## Learning Outcomes Demonstrated

- Microservices architecture design
- Docker containerization of independent services
- Docker Compose multi-container orchestration
- Docker networking (internal DNS between services)
- Persistent storage with Docker volumes
- Secure environment variable management