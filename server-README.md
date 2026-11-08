# food-order-server

Node.js + Express + MySQL backend for the food-ordering mini program.

## Install

```bash
cd server
npm install
```

## Environment

Copy `.env.example` to `.env` and adjust values:

```bash
cp .env.example .env
```

## Database

Make sure MySQL is running, then:

```bash
npm run db:init
```

## Run

Development:

```bash
npm run dev
```

Production:

```bash
npm start
```

## Smoke test

```bash
node scripts/smoke.js
```

## Sample curl

```bash
curl http://localhost:3000/health
curl http://localhost:3000/api/v1/store
curl http://localhost:3000/api/v1/categories
curl http://localhost:3000/api/v1/dishes
```

Admin login:

```bash
curl -X POST http://localhost:3000/api/v1/admin/login -H 'Content-Type: application/json' -d '{"username":"admin","password":"admin123"}'
```
