import { createClient } from "@supabase/supabase-js";
const { url, anon, database } = await (await fetch("/config.json")).json();
const app = createClient(url, anon, {
  db: { schema: "app" },
  auth: { storageKey: database },
});
const bucket = app.storage.from("files");
const el = (id) => document.getElementById(id);
function read({ data, error }) {
  if (error) throw error;
  return data;
}
async function act(task) {
  el("message").textContent = "";
  try {
    await task();
  } catch (e) {
    el("message").textContent = e.message || "Request failed. Try again.";
  }
}
function item(label, actions) {
  const row = document.createElement("li"),
    text = document.createElement("span");
  text.textContent = label;
  row.append(text);
  for (const [title, fn] of Object.entries(actions)) {
    const button = document.createElement("button");
    button.textContent = title;
    button.onclick = () =>
      act(async () => {
        button.disabled = true;
        try {
          await fn();
        } finally {
          button.disabled = false;
        }
      });
    row.append(button);
  }
  return row;
}
async function render() {
  const user = read(await app.auth.getSession()).session?.user;
  el("login").hidden = !!user;
  el("account").hidden = el("logout").hidden = !user;
  el("notes").replaceChildren();
  el("files").replaceChildren();
  el("identity").textContent = user?.email ?? "";
  if (!user) return;
  const [notes, files] = await Promise.all([
    app
      .from("notes")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    bucket.list(user.id, { limit: 100 }),
  ]);
  if (read(await app.auth.getSession()).session?.user.id !== user.id) return;
  el("notes").replaceChildren(
    ...read(notes).map((n) =>
      item(n.body, {
        Delete: async () => {
          if (!confirm("Delete this note?")) return;
          read(await app.from("notes").delete().eq("id", n.id));
          await render();
        },
      }),
    ),
  );
  el("files").replaceChildren(
    ...read(files).map((f) => {
      const key = user.id + "/" + f.name;
      return item(f.name, {
        Download: async () => {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(read(await bucket.download(key)));
          a.download = f.name;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        },
        Delete: async () => {
          if (!confirm("Delete " + f.name + "?")) return;
          read(await bucket.remove([key]));
          await render();
        },
      });
    }),
  );
}
function form(id, submit) {
  const node = el(id);
  node.onsubmit = (e) => {
    e.preventDefault();
    act(async () => {
      const button = node.querySelector("button");
      button.disabled = true;
      try {
        await submit(Object.fromEntries(new FormData(node)));
        node.reset();
        await render();
      } finally {
        button.disabled = false;
      }
    });
  };
}
form("login", async (credentials) =>
  read(await app.auth.signInWithPassword(credentials)),
);
form("note", async ({ body }) =>
  read(await app.from("notes").insert({ body })),
);
form("upload", async ({ file }) => {
  if (file.size > 8388608) throw Error("Choose a file up to 8 MB.");
  const user = read(await app.auth.getUser()).user;
  read(await bucket.upload(user.id + "/" + file.name, file));
});
el("logout").onclick = () =>
  act(async () => {
    read(await app.auth.signOut());
    el("note").reset();
    el("upload").reset();
    await render();
  });
await act(render);
