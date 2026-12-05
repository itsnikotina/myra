import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = (id) => document.getElementById(id);
let me = null;
let st = {};

const fmt = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const show = (id) => {
  for (const x of ["login", "denied", "app"]) $(x).hidden = x !== id;
  $("logout").hidden = id === "login";
};

async function send(action, payload = {}) {
  const { error } = await db.from("commands").insert({ discord_id: me, action, payload });
  if (error) {
    $("error").textContent = error.message;
    $("error").hidden = false;
  }
}

function row(item, buttons) {
  const li = document.createElement("li");
  const img = document.createElement("img");
  img.src = item.thumb || "";
  img.alt = "";
  const t = document.createElement("div");
  t.className = "t";
  const a = document.createElement("div");
  a.textContent = item.title;
  const b = document.createElement("div");
  b.className = "muted";
  const tag = item.source === "deezer" ? "Deezer" : item.source === "spotify" ? "Spotify" : item.source === "youtube" ? "YouTube" : "";
  b.textContent = `${item.artist || ""} ${item.duration ? "· " + fmt(item.duration) : ""} ${tag ? "· " + tag : ""}`;
  t.append(a, b);
  li.append(img, t);
  for (const [label, fn] of buttons) {
    const btn = document.createElement("button");
    btn.textContent = label;
    btn.onclick = fn;
    li.append(btn);
  }
  return li;
}

function position() {
  if (!st.current) return 0;
  const now = st.paused ? st.pausedAt : Date.now();
  return Math.max(0, (now - st.startedAt) / 1000);
}

function render() {
  const online = st.online && Date.now() - st.online < 60000;
  $("status").textContent = online ? "bot online" : "bot offline";
  $("status").className = "pill " + (online ? "on" : "off");
  const c = st.current;
  $("title").textContent = c ? c.title : "Nada tocando";
  $("artist").textContent = c ? c.artist : "";
  $("channel").textContent = st.channel ? `🔈 ${st.channel}` : "";
  $("cover").hidden = !c || !c.thumb;
  if (c && c.thumb) $("cover").src = c.thumb;
  $("toggle").textContent = c && !st.paused ? "⏸" : "▶";
  $("dur").textContent = fmt(c?.duration);
  if (document.activeElement !== $("volume") && st.volume != null) $("volume").value = st.volume;
  $("error").hidden = !st.error;
  $("error").textContent = st.error || "";

  const q = $("queue");
  q.replaceChildren(...(st.queue || []).map((it, i) => row(it, [["✕", () => send("remove", { index: i })]])));
  const r = $("results");
  r.replaceChildren(
    ...((st.search && st.search.results) || []).map((it) =>
      row(it, [["▶", () => send("play", { item: it })], ["＋", () => send("enqueue", { item: it })]]),
    ),
  );
}

setInterval(() => {
  const d = st.current?.duration || 0;
  const p = position();
  $("cur").textContent = fmt(p);
  if (d && document.activeElement !== $("seek")) $("seek").value = Math.min(1000, (p / d) * 1000);
  render_status_only();
}, 500);
function render_status_only() {
  const online = st.online && Date.now() - st.online < 60000;
  $("status").className = "pill " + (online ? "on" : "off");
  $("status").textContent = online ? "bot online" : "bot offline";
}

$("toggle").onclick = () => send(st.current ? "toggle" : "resume");
$("skip").onclick = () => send("skip");
$("stop").onclick = () => send("stop");
$("leave").onclick = () => send("leave");
$("volume").onchange = (e) => send("volume", { value: Number(e.target.value) });
$("seek").onchange = (e) => {
  const d = st.current?.duration || 0;
  if (d) send("seek", { sec: (Number(e.target.value) / 1000) * d });
};
$("searchForm").onsubmit = (e) => {
  e.preventDefault();
  const q = $("q").value.trim();
  if (!q) return;
  if (/^https?:\/\//i.test(q)) send("play", { q });
  else send("search", { q });
};
$("loginBtn").onclick = () =>
  db.auth.signInWithOAuth({
    provider: "discord",
    options: { redirectTo: location.origin + location.pathname },
  });
$("logout").onclick = async () => {
  await db.auth.signOut();
  location.reload();
};

async function boot() {
  const { data } = await db.auth.getSession();
  const user = data.session?.user;
  if (!user) return show("login");
  me = user.user_metadata?.provider_id || user.user_metadata?.sub;
  const { data: row0, error } = await db.from("player_state").select("state").eq("id", 1).maybeSingle();
  if (error || !row0) return show("denied"); // RLS bloqueou: ID fora da lista
  st = row0.state || {};
  show("app");
  render();
  db.channel("myra-state")
    .on("postgres_changes", { event: "*", schema: "public", table: "player_state" }, (p) => {
      st = p.new.state || {};
      render();
    })
    .subscribe();
}
boot();
