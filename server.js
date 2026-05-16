require("dotenv").config();

const path = require("path");
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Database = require("better-sqlite3");

const app = express();
const db = new Database(path.join(__dirname, "blog.db"));
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || "replace-this-secret-in-production";

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

db.pragma("foreign_keys = ON");
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    body TEXT NOT NULL,
    post_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email };
}

function issueToken(user) {
  return jwt.sign(publicUser(user), JWT_SECRET, { expiresIn: "7d" });
}

function authenticate(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: "Authentication required." });
  }

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    return next();
  } catch {
    return res.status(401).json({ message: "Invalid or expired token." });
  }
}

function requirePostOwner(req, res, next) {
  const post = db.prepare("SELECT * FROM posts WHERE id = ?").get(req.params.id);

  if (!post) {
    return res.status(404).json({ message: "Post not found." });
  }

  if (post.user_id !== req.user.id) {
    return res.status(403).json({ message: "Only the author can change this post." });
  }

  req.post = post;
  return next();
}

app.post("/api/auth/register", (req, res) => {
  const name = String(req.body.name || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");

  if (!name || !email || password.length < 6) {
    return res.status(400).json({ message: "Name, email, and a 6+ character password are required." });
  }

  try {
    const passwordHash = bcrypt.hashSync(password, 10);
    const result = db
      .prepare("INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)")
      .run(name, email, passwordHash);
    const user = db.prepare("SELECT id, name, email FROM users WHERE id = ?").get(result.lastInsertRowid);

    return res.status(201).json({ user: publicUser(user), token: issueToken(user) });
  } catch (error) {
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
      return res.status(409).json({ message: "An account already exists for that email." });
    }

    return res.status(500).json({ message: "Could not create account." });
  }
});

app.post("/api/auth/login", (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ message: "Invalid email or password." });
  }

  return res.json({ user: publicUser(user), token: issueToken(user) });
});

app.get("/api/me", authenticate, (req, res) => {
  res.json({ user: req.user });
});

app.get("/api/posts", (req, res) => {
  const posts = db
    .prepare(`
      SELECT
        posts.id,
        posts.title,
        posts.content,
        posts.user_id AS userId,
        posts.created_at AS createdAt,
        posts.updated_at AS updatedAt,
        users.name AS authorName,
        COUNT(comments.id) AS commentCount
      FROM posts
      JOIN users ON users.id = posts.user_id
      LEFT JOIN comments ON comments.post_id = posts.id
      GROUP BY posts.id
      ORDER BY posts.created_at DESC
    `)
    .all();

  res.json({ posts });
});

app.get("/api/posts/:id", (req, res) => {
  const post = db
    .prepare(`
      SELECT
        posts.id,
        posts.title,
        posts.content,
        posts.user_id AS userId,
        posts.created_at AS createdAt,
        posts.updated_at AS updatedAt,
        users.name AS authorName
      FROM posts
      JOIN users ON users.id = posts.user_id
      WHERE posts.id = ?
    `)
    .get(req.params.id);

  if (!post) {
    return res.status(404).json({ message: "Post not found." });
  }

  const comments = db
    .prepare(`
      SELECT
        comments.id,
        comments.body,
        comments.user_id AS userId,
        comments.created_at AS createdAt,
        users.name AS authorName
      FROM comments
      JOIN users ON users.id = comments.user_id
      WHERE comments.post_id = ?
      ORDER BY comments.created_at ASC
    `)
    .all(req.params.id);

  return res.json({ post, comments });
});

app.post("/api/posts", authenticate, (req, res) => {
  const title = String(req.body.title || "").trim();
  const content = String(req.body.content || "").trim();

  if (!title || !content) {
    return res.status(400).json({ message: "Title and content are required." });
  }

  const result = db
    .prepare("INSERT INTO posts (title, content, user_id) VALUES (?, ?, ?)")
    .run(title, content, req.user.id);

  const post = db.prepare("SELECT * FROM posts WHERE id = ?").get(result.lastInsertRowid);
  return res.status(201).json({ post });
});

app.put("/api/posts/:id", authenticate, requirePostOwner, (req, res) => {
  const title = String(req.body.title || "").trim();
  const content = String(req.body.content || "").trim();

  if (!title || !content) {
    return res.status(400).json({ message: "Title and content are required." });
  }

  db.prepare("UPDATE posts SET title = ?, content = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(
    title,
    content,
    req.params.id,
  );

  const post = db.prepare("SELECT * FROM posts WHERE id = ?").get(req.params.id);
  return res.json({ post });
});

app.delete("/api/posts/:id", authenticate, requirePostOwner, (req, res) => {
  db.prepare("DELETE FROM posts WHERE id = ?").run(req.params.id);
  return res.status(204).send();
});

app.post("/api/posts/:id/comments", authenticate, (req, res) => {
  const body = String(req.body.body || "").trim();
  const post = db.prepare("SELECT id FROM posts WHERE id = ?").get(req.params.id);

  if (!post) {
    return res.status(404).json({ message: "Post not found." });
  }

  if (!body) {
    return res.status(400).json({ message: "Comment cannot be empty." });
  }

  const result = db
    .prepare("INSERT INTO comments (body, post_id, user_id) VALUES (?, ?, ?)")
    .run(body, req.params.id, req.user.id);

  const comment = db
    .prepare(`
      SELECT
        comments.id,
        comments.body,
        comments.user_id AS userId,
        comments.created_at AS createdAt,
        users.name AS authorName
      FROM comments
      JOIN users ON users.id = comments.user_id
      WHERE comments.id = ?
    `)
    .get(result.lastInsertRowid);

  return res.status(201).json({ comment });
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`Blog platform running at http://localhost:${PORT}`);
});
