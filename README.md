# Test Demo - Development Setup

## Prerequisites

- Node.js 20+
- pnpm
- Docker & Docker Compose

## Getting Started

### 1. Start Docker Services

This starts PostgreSQL and MinIO (S3-compatible storage):

```bash
docker compose up -d
```

### 2. Environment Variables

Change `.env.example` to `.env` (For testing, don't use Google Auth)

### 3. Create MinIO Bucket

Open the MinIO console at http://localhost:9001 and login:
- Username: `minioadmin`
- Password: `minioadmin`

Create a bucket named `test-demo`.

### 4. Install Dependencies

```bash
pnpm install
```

### 5. Run Database Migrations

```bash
pnpm db:migrate
```

### 6. Start Development Server

```bash
pnpm dev
```

The app will be running at http://localhost:3000

## Available Scripts

| Command | Description |
|---------|-------------|
| `pnpm dev` | Start development server |
| `pnpm build` | Build for production |
| `pnpm db:migrate` | Run database migrations |
| `pnpm db:studio` | Open Drizzle Studio (database UI) |
| `pnpm lint` | Run linter |
| `pnpm format` | Format code |
