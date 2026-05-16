const state = {
  token: localStorage.getItem("blogToken"),
  user: JSON.parse(localStorage.getItem("blogUser") || "null"),
  authMode: "login",
};

const sessionPanel = document.querySelector("#sessionPanel");
const postsEl = document.querySelector("#posts");
const messageEl = document.querySelector("#message");
const authDialog = document.querySelector("#authDialog");
const authForm = document.querySelector("#authForm");
const authTitle = document.querySelector("#authTitle");
const nameField = document.querySelector("#nameField");
const switchAuthBtn = document.querySelector("#switchAuthBtn");
const postForm = document.querySelector("#postForm");
const postFormTitle = document.querySelector("#postFormTitle");
const cancelEditBtn = document.querySelector("#cancelEditBtn");

function setMessage(text = "") {
  messageEl.textContent = text;
}

async function api(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...options.headers };

  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  const response = await fetch(path, { ...options, headers });

  if (response.status === 204) {
    return null;
  }

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Something went wrong.");
  }

  return data;
}

function saveSession(user, token) {
  state.user = user;
  state.token = token;
  localStorage.setItem("blogUser", JSON.stringify(user));
  localStorage.setItem("blogToken", token);
  renderSession();
}

function clearSession() {
  state.user = null;
  state.token = null;
  localStorage.removeItem("blogUser");
  localStorage.removeItem("blogToken");
  renderSession();
  renderPosts();
}

function renderSession() {
  sessionPanel.innerHTML = "";

  if (state.user) {
    const name = document.createElement("strong");
    name.textContent = state.user.name;

    const logout = document.createElement("button");
    logout.type = "button";
    logout.className = "secondary";
    logout.textContent = "Logout";
    logout.addEventListener("click", clearSession);

    sessionPanel.append(name, logout);
    return;
  }

  const login = document.createElement("button");
  login.type = "button";
  login.textContent = "Login";
  login.addEventListener("click", () => openAuth("login"));

  const register = document.createElement("button");
  register.type = "button";
  register.className = "secondary";
  register.textContent = "Register";
  register.addEventListener("click", () => openAuth("register"));

  sessionPanel.append(login, register);
}

function openAuth(mode) {
  state.authMode = mode;
  authTitle.textContent = mode === "login" ? "Login" : "Create Account";
  authForm.querySelector("#authSubmit").textContent = mode === "login" ? "Login" : "Register";
  switchAuthBtn.textContent = mode === "login" ? "Create account" : "Use login";
  nameField.hidden = mode === "login";
  authForm.reset();
  authDialog.showModal();
}

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

async function loadPosts() {
  const { posts } = await api("/api/posts");
  return Promise.all(posts.map(async (post) => {
    const details = await api(`/api/posts/${post.id}`);
    return { ...post, comments: details.comments };
  }));
}

function renderPosts(posts = []) {
  postsEl.innerHTML = "";

  if (!posts.length) {
    const empty = document.createElement("p");
    empty.className = "meta";
    empty.textContent = "No posts yet. Be the first to publish.";
    postsEl.append(empty);
    return;
  }

  posts.forEach((post) => postsEl.append(renderPost(post)));
}

function renderPost(post) {
  const article = document.createElement("article");
  article.className = "post";

  const isOwner = state.user && state.user.id === post.userId;
  const comments = post.comments || [];

  article.innerHTML = `
    <header>
      <div>
        <h3></h3>
        <div class="meta"></div>
      </div>
      <div class="post-tools"></div>
    </header>
    <div class="content"></div>
    <section class="comments">
      <strong>Comments (${comments.length})</strong>
      <div class="comment-list"></div>
    </section>
  `;

  article.querySelector("h3").textContent = post.title;
  article.querySelector(".meta").textContent = `By ${post.authorName} · ${formatDate(post.createdAt)}`;
  article.querySelector(".content").textContent = post.content;

  const tools = article.querySelector(".post-tools");

  if (isOwner) {
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "secondary";
    edit.textContent = "Edit";
    edit.addEventListener("click", () => startEdit(post));

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "secondary";
    remove.textContent = "Delete";
    remove.addEventListener("click", () => deletePost(post.id));

    tools.append(edit, remove);
  }

  const list = article.querySelector(".comment-list");
  comments.forEach((comment) => {
    const row = document.createElement("div");
    row.className = "comment";
    row.innerHTML = `<span class="meta"></span><p></p>`;
    row.querySelector(".meta").textContent = `${comment.authorName} · ${formatDate(comment.createdAt)}`;
    row.querySelector("p").textContent = comment.body;
    list.append(row);
  });

  if (state.user) {
    const form = document.createElement("form");
    form.className = "comment-form";
    form.innerHTML = `
      <input type="text" name="body" placeholder="Add a comment" required />
      <button type="submit">Comment</button>
    `;
    form.addEventListener("submit", (event) => addComment(event, post.id));
    article.querySelector(".comments").append(form);
  }

  return article;
}

function startEdit(post) {
  document.querySelector("#postId").value = post.id;
  document.querySelector("#postTitle").value = post.title;
  document.querySelector("#postContent").value = post.content;
  postFormTitle.textContent = "Edit Post";
  postForm.querySelector("button[type='submit']").textContent = "Save";
  cancelEditBtn.hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetPostForm() {
  postForm.reset();
  document.querySelector("#postId").value = "";
  postFormTitle.textContent = "Create Post";
  postForm.querySelector("button[type='submit']").textContent = "Publish";
  cancelEditBtn.hidden = true;
}

async function refreshPosts() {
  try {
    setMessage("");
    const posts = await loadPosts();
    renderPosts(posts);
  } catch (error) {
    setMessage(error.message);
  }
}

async function deletePost(id) {
  if (!confirm("Delete this post?")) {
    return;
  }

  try {
    await api(`/api/posts/${id}`, { method: "DELETE" });
    await refreshPosts();
  } catch (error) {
    setMessage(error.message);
  }
}

async function addComment(event, postId) {
  event.preventDefault();
  const body = new FormData(event.currentTarget).get("body");

  try {
    await api(`/api/posts/${postId}/comments`, {
      method: "POST",
      body: JSON.stringify({ body }),
    });
    await refreshPosts();
  } catch (error) {
    setMessage(error.message);
  }
}

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const payload = {
    name: document.querySelector("#authName").value,
    email: document.querySelector("#authEmail").value,
    password: document.querySelector("#authPassword").value,
  };

  try {
    const path = state.authMode === "login" ? "/api/auth/login" : "/api/auth/register";
    const { user, token } = await api(path, { method: "POST", body: JSON.stringify(payload) });
    saveSession(user, token);
    authDialog.close();
    await refreshPosts();
  } catch (error) {
    setMessage(error.message);
  }
});

switchAuthBtn.addEventListener("click", () => openAuth(state.authMode === "login" ? "register" : "login"));

postForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!state.user) {
    openAuth("login");
    return;
  }

  const id = document.querySelector("#postId").value;
  const payload = {
    title: document.querySelector("#postTitle").value,
    content: document.querySelector("#postContent").value,
  };

  try {
    await api(id ? `/api/posts/${id}` : "/api/posts", {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(payload),
    });
    resetPostForm();
    await refreshPosts();
  } catch (error) {
    setMessage(error.message);
  }
});

cancelEditBtn.addEventListener("click", resetPostForm);
document.querySelector("#refreshBtn").addEventListener("click", refreshPosts);

renderSession();
refreshPosts();
