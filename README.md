# Blog Platform with Comments

A full-stack blogging platform where users can register, log in, publish posts, edit/delete their own posts, and comment on posts.

## Tech Stack

- Node.js + Express REST API
- SQLite database through `better-sqlite3`
- JWT authentication
- Static HTML/CSS/JavaScript frontend

## Run Locally

```bash
npm install
npm start
```

Open `http://localhost:3000`.

## API

- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/me`
- `GET /api/posts`
- `GET /api/posts/:id`
- `POST /api/posts`
- `PUT /api/posts/:id`
- `DELETE /api/posts/:id`
- `POST /api/posts/:id/comments`
