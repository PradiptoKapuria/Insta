import { useEffect, useRef, useState } from "react";
import { initializeApp } from "firebase/app";
import {
  getAuth,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendEmailVerification,
  sendPasswordResetEmail,
} from "firebase/auth";
import {
  getFirestore,
  collection,
  doc,
  query,
  where,
  orderBy,
  limit,
  limitToLast,
  onSnapshot,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  serverTimestamp,
} from "firebase/firestore";

/* ───────────── 1. PASTE YOUR FIREBASE CONFIG HERE ───────────── */
const firebaseConfig = {
  apiKey: "AIzaSyCOxeEb7dyDvzQsTS3-x9ZQ-I3LAg5kOb0",
  authDomain: "chattingapp-6c1a1.firebaseapp.com",
  projectId: "chattingapp-6c1a1",
  storageBucket: "chattingapp-6c1a1.firebasestorage.app",
  messagingSenderId: "955911545695",
  appId: "1:955911545695:web:c64abed96baf7421978cea"
};

const configured = !firebaseConfig.apiKey.startsWith("YOUR_");
const app = configured ? initializeApp(firebaseConfig) : null;
// Firebase remembers the signed-in user on the device until signOut() is called.
const auth = configured ? getAuth(app) : null;
const db = configured ? getFirestore(app) : null;
/* ───────────── Helpers ───────────── */
// Document IDs can't contain "/", so usernames are encoded here (the rules do the same).
const usernameKey = (name) => "u:" + name.replaceAll("%", "%25").replaceAll("/", "%2F");
const pairId = (a, b) => [a, b].sort().join("_");
const DAY = 24 * 60 * 60 * 1000;

const millis = (t) => (t ? t.toMillis() : 0);
const read = (d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) });

function ago(t) {
  if (!t) return "";
  const s = Math.max(0, (Date.now() - millis(t)) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

function authMessage(code) {
  const messages = {
    "auth/email-already-in-use": "An account with that email already exists.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/invalid-credential": "Wrong email or password.",
    "auth/user-not-found": "Wrong email or password.",
    "auth/wrong-password": "Wrong email or password.",
    "auth/weak-password": "Password must be at least 6 characters.",
    "auth/too-many-requests": "Too many attempts. Try again later.",
    "auth/network-request-failed": "No internet connection.",
  };
  return messages[code] || `Something went wrong (${code}).`;
}

function sendMessage(chatId, uid, text, replyTo) {
  const batch = writeBatch(db);
  batch.set(doc(collection(db, "chats", chatId, "messages")), {
    from: uid,
    text,
    createdAt: serverTimestamp(),
    ...(replyTo ? { replyTo } : {}),
  });
  batch.update(doc(db, "chats", chatId), {
    lastText: text,
    lastFrom: uid,
    lastAt: serverTimestamp(),
  });
  return batch.commit();
}

/* ───────────── Small UI pieces ───────────── */
const ICONS = {
  back: "M15 4l-8 8 8 8",
  logout: "M10 4H5v16h5M14 8l4 4-4 4M18 12H9",
  compose: "M11 4H5a1 1 0 00-1 1v14a1 1 0 001 1h14a1 1 0 001-1v-6M18 3l3 3-9 9H9v-3z",
  search: "M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4",
  heart: "M12 20s-8-5-8-11a4.5 4.5 0 018-2.8A4.5 4.5 0 0120 9c0 6-8 11-8 11z",
  send: "M21 3L10 14M21 3l-7 18-4-7-7-4z",
};

const Icon = ({ name, size = 26 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={ICONS[name]} />
  </svg>
);

function Avatar({ name = "?", size = 56 }) {
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <div className="avatar" style={{
      width: size, height: size, fontSize: size * 0.4,
      background: `linear-gradient(135deg, hsl(${hue} 80% 62%), hsl(${(hue + 60) % 360} 75% 48%))`,
    }}>
      {[...name][0].toUpperCase()}
    </div>
  );
}

/* ───────────── Log in / Sign up ───────────── */
function AuthScreen() {
  const [signup, setSignup] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setInfo("");
    setBusy(true);
    try {
      if (signup) {
        const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password);
        // If this fails, the next screen has a "Resend" button.
        await sendEmailVerification(user).catch(console.error);
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (err) {
      setError(authMessage(err.code));
      setBusy(false);
    }
  }

  async function forgot() {
    setError("");
    setInfo("");
    if (!email.trim()) return setError("Type your email first, then tap Forgot password.");
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setInfo("If that email has an account, a reset link is on its way.");
    } catch (err) {
      setError(authMessage(err.code));
    }
  }

  return (
    <form className="auth" onSubmit={submit}>
      <h1>Chatter</h1>
      <p className="muted">{signup ? "Create your account" : "Welcome back"}</p>
      <input placeholder="Email" type="email" autoComplete="email"
        value={email} onChange={(e) => setEmail(e.target.value)} required />
      <input placeholder="Password" type="password" minLength={6}
        autoComplete={signup ? "new-password" : "current-password"}
        value={password} onChange={(e) => setPassword(e.target.value)} required />
      {error && <p className="error">{error}</p>}
      {info && <p className="muted">{info}</p>}
      <button className="primary" disabled={busy}>
        {busy ? "Please wait…" : signup ? "Sign up" : "Log in"}
      </button>
      {!signup && <button type="button" className="link" onClick={forgot}>Forgot password?</button>}
      <button type="button" className="link"
        onClick={() => { setSignup(!signup); setError(""); setInfo(""); }}>
        {signup ? "Already have an account? Log in" : "New here? Sign up"}
      </button>
    </form>
  );
}

/* ───────────── Waiting for the email link to be clicked ───────────── */
function VerifyScreen({ user, onVerified }) {
  const [info, setInfo] = useState("");

  async function check() {
    try {
      await user.reload();
      if (!user.emailVerified) return setInfo("Not verified yet. Click the link in your email first.");
      await user.getIdToken(true); // so the database rules see the verification
      onVerified();
    } catch (err) {
      setInfo(authMessage(err.code));
    }
  }

  async function resend() {
    try {
      await sendEmailVerification(user);
      setInfo("Sent. Check your inbox and spam folder.");
    } catch (err) {
      setInfo(authMessage(err.code));
    }
  }

  return (
    <div className="auth">
      <h2>Check your email</h2>
      <p className="muted">Open the verification link sent to {user.email}, then come back here.</p>
      {info && <p className="muted">{info}</p>}
      <button className="primary" onClick={check}>I've verified my email</button>
      <button className="link" onClick={resend}>Resend email</button>
      <button className="link" onClick={() => signOut(auth)}>Use a different account</button>
    </div>
  );
}

/* ───────────── Choosing a username (first login only) ───────────── */
function UsernameScreen({ user }) {
  const [username, setUsername] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const name = username.trim().toLowerCase();
    const length = [...name].length; // counts an emoji as one character
    if (length < 3 || length > 20) return setError("Username must be 3–20 characters.");
    setError("");
    setBusy(true);
    // Both documents are saved together. The rules reject a name that already exists.
    const batch = writeBatch(db);
    batch.set(doc(db, "usernames", usernameKey(name)), { uid: user.uid });
    batch.set(doc(db, "users", user.uid), { username: name });
    try {
      await batch.commit();
    } catch (err) {
      setError(err.code === "permission-denied" ? "That username is taken." : authMessage(err.code));
      setBusy(false);
    }
  }

  return (
    <form className="auth" onSubmit={submit}>
      <h2>Pick a username</h2>
      <p className="muted">Friends will search for you by this name. It can't be changed later.</p>
      <input placeholder="Username" autoCapitalize="none" value={username}
        onChange={(e) => setUsername(e.target.value)} required />
      {error && <p className="error">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? "Saving…" : "Continue"}</button>
      <button type="button" className="link" onClick={() => signOut(auth)}>Log out</button>
    </form>
  );
}

/* ───────────── Stories + notes row ─────────────
   STORIES GO HERE LATER. Each circle below is ready to open a story:
   replace the `onStory` handler with your story viewer / uploader.  */
function StoriesRow({ me, friends, notes, onMyNote, onFriendNote, onStory }) {
  const noteOf = (uid) => {
    const n = notes[uid];
    return n?.text && Date.now() - millis(n.at) < DAY ? n.text : "";
  };

  return (
    <div className="stories">
      <div className="story">
        <button className="bubble" onClick={onMyNote}><span>{noteOf(me.uid) || "Note…"}</span></button>
        <button className="ring" onClick={onStory} aria-label="Add story">
          <Avatar name={me.username} size={76} />
          <span className="plus">+</span>
        </button>
        <span>Your story</span>
      </div>

      {friends.map((f) => (
        <div className="story" key={f.uid}>
          {noteOf(f.uid) ? (
            <button className="bubble" onClick={() => onFriendNote(f, noteOf(f.uid))}>
              <span>{noteOf(f.uid)}</span>
            </button>
          ) : <span className="bubble hidden" />}
          <button className="ring" onClick={onStory} aria-label={`${f.username}'s story`}>
            <Avatar name={f.username} size={76} />
          </button>
          <span>{f.username}</span>
        </div>
      ))}
    </div>
  );
}

/* ───────────── Bottom sheets ───────────── */
function Sheet({ onClose, children }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

function MyNoteSheet({ current, onSave, onClose }) {
  const [text, setText] = useState(current);
  return (
    <Sheet onClose={onClose}>
      <b>Your note</b>
      <p className="muted">Friends can see it for 24 hours. Leave it empty to remove it.</p>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); onSave(text.trim()); }}>
        <input autoFocus maxLength={60} value={text} placeholder="Share a thought…"
          onChange={(e) => setText(e.target.value)} />
        <button className="link">Save</button>
      </form>
    </Sheet>
  );
}

function ReplySheet({ friend, note, onSend, onClose }) {
  const [text, setText] = useState("");
  return (
    <Sheet onClose={onClose}>
      <div className="row plain">
        <Avatar name={friend.username} />
        <div className="grow">
          <div><b>{friend.username}</b> <span className="muted">shared a note</span></div>
          <div>{note}</div>
        </div>
      </div>
      <div className="replyline">
        <form className="composer grow"
          onSubmit={(e) => { e.preventDefault(); if (text.trim()) onSend(text.trim()); }}>
          <input autoFocus maxLength={1000} value={text} placeholder={`Reply to ${friend.username}…`}
            onChange={(e) => setText(e.target.value)} />
          {text.trim()
            ? <button className="link">Send</button>
            : ["🥺", "🥰", "👀"].map((emoji) => (
              <button type="button" className="emoji" key={emoji} onClick={() => onSend(emoji)}>{emoji}</button>
            ))}
        </form>
        <button className="iconbtn" onClick={() => onSend("❤️")} aria-label="Send heart">
          <Icon name="heart" size={30} />
        </button>
      </div>
    </Sheet>
  );
}

/* ───────────── One conversation ───────────── */
function ChatScreen({ me, chat, friend, onBack, onError }) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const end = useRef(null);

  useEffect(() => {
    const q = query(collection(db, "chats", chat.id, "messages"), orderBy("createdAt"), limitToLast(200));
    return onSnapshot(q, (s) => setMessages(s.docs.map(read)), onError);
  }, [chat.id]);

  useEffect(() => { end.current?.scrollIntoView(); }, [messages.length]);

  // Mark incoming messages as read while the chat is open.
  useEffect(() => {
    if (chat.lastFrom && chat.lastFrom !== me.uid && millis(chat.readAt?.[me.uid]) < millis(chat.lastAt))
      updateDoc(doc(db, "chats", chat.id), { [`readAt.${me.uid}`]: serverTimestamp() }).catch(onError);
  }, [chat.id, chat.lastAt?.toMillis()]);

  function submit(e) {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    setText("");
    sendMessage(chat.id, me.uid, value).catch((err) => { setText(value); onError(err); });
  }

  return (
    <>
      <header>
        <button className="iconbtn" onClick={onBack} aria-label="Back"><Icon name="back" /></button>
        <Avatar name={friend.username} size={36} />
        <h2 className="grow">{friend.username}</h2>
      </header>
      <div className="messages">
        {messages.length === 0 && <p className="empty">Say hi to {friend.username} 👋</p>}
        {messages.map((m) => (
          <div key={m.id} className={`msg ${m.from === me.uid ? "mine" : ""}`}>
            {m.replyTo && <small className="muted">Reply to note: {m.replyTo}</small>}
            <p>{m.text}</p>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form className="composer bottom" onSubmit={submit}>
        <input maxLength={1000} value={text} placeholder="Message…" onChange={(e) => setText(e.target.value)} />
        <button className="iconbtn blue" aria-label="Send"><Icon name="send" /></button>
      </form>
    </>
  );
}

/* ───────────── Main inbox ───────────── */
function Home({ me }) {
  const [chats, setChats] = useState([]);
  const [incoming, setIncoming] = useState([]);
  const [outgoing, setOutgoing] = useState([]);
  const [notes, setNotes] = useState({});
  const [tab, setTab] = useState("messages");
  const [openId, setOpenId] = useState(null);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [toast, setToast] = useState("");
  const searchBox = useRef(null);

  const onError = (err) => {
    console.error(err);
    setToast("Something went wrong. Check your connection and Firestore rules.");
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  // Live data: my chats (= friends) and friend requests.
  useEffect(() => {
    const listen = (q, set) => onSnapshot(q, (s) => set(s.docs.map(read)), onError);
    const stops = [
      listen(query(collection(db, "chats"), where("members", "array-contains", me.uid)), setChats),
      listen(query(collection(db, "requests"), where("to", "==", me.uid)), setIncoming),
      listen(query(collection(db, "requests"), where("from", "==", me.uid)), setOutgoing),
    ];
    return () => stops.forEach((stop) => stop());
  }, [me.uid]);

  const friendOf = (chat) => {
    const uid = chat.members.find((m) => m !== me.uid);
    return { uid, username: chat.names[uid] };
  };
  const sorted = [...chats].sort((a, b) => millis(b.lastAt) - millis(a.lastAt));
  const friends = sorted.map(friendOf);

  // Live notes for me and each friend.
  const noteIds = [me.uid, ...friends.map((f) => f.uid)].sort().join(",");
  useEffect(() => {
    const stops = noteIds.split(",").map((uid) =>
      onSnapshot(doc(db, "notes", uid), (s) => {
        setNotes((all) => ({ ...all, [uid]: s.data({ serverTimestamps: "estimate" }) }));
      }, onError)
    );
    return () => stops.forEach((stop) => stop());
  }, [noteIds]);

  // Search people by the start of their username.
  useEffect(() => {
    const term = search.trim().toLowerCase();
    setResults(null);
    if (!term) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const snap = await getDocs(query(collection(db, "users"),
          where("username", ">=", term), where("username", "<=", term + "\uf8ff"), limit(10)));
        if (!cancelled) setResults(snap.docs.map(read).filter((u) => u.id !== me.uid));
      } catch (err) { onError(err); }
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [search]);

  const sendRequest = (user) =>
    setDoc(doc(db, "requests", `${me.uid}_${user.id}`), {
      from: me.uid, fromName: me.username,
      to: user.id, toName: user.username,
      createdAt: serverTimestamp(),
    }).catch(onError);

  function accept(req) {
    const id = pairId(me.uid, req.from);
    const batch = writeBatch(db);
    batch.set(doc(db, "chats", id), {
      members: [me.uid, req.from].sort(),
      names: { [me.uid]: me.username, [req.from]: req.fromName },
      lastText: "", lastFrom: "", lastAt: serverTimestamp(), readAt: {},
    });
    batch.delete(doc(db, "requests", req.id));
    const mine = outgoing.find((r) => r.to === req.from); // we both sent one
    if (mine) batch.delete(doc(db, "requests", mine.id));
    batch.commit().catch(onError);
  }

  const decline = (req) => deleteDoc(doc(db, "requests", req.id)).catch(onError);

  function action(user) {
    const chat = chats.find((c) => c.members.includes(user.id));
    if (chat) return <button className="pill" onClick={() => { setOpenId(chat.id); setSearch(""); }}>Message</button>;
    const theirs = incoming.find((r) => r.from === user.id);
    if (theirs) return <button className="pill solid" onClick={() => accept(theirs)}>Accept</button>;
    if (outgoing.some((r) => r.to === user.id)) return <button className="pill" disabled>Requested</button>;
    return <button className="pill solid" onClick={() => sendRequest(user)}>Add friend</button>;
  }

  const unread = (c) => c.lastFrom && c.lastFrom !== me.uid && millis(c.readAt?.[me.uid]) < millis(c.lastAt);

  const openChat = chats.find((c) => c.id === openId);
  if (openChat)
    return (
      <ChatScreen key={openId} me={me} chat={openChat} friend={friendOf(openChat)}
        onBack={() => setOpenId(null)} onError={onError} />
    );

  return (
    <>
      <header>
        <button className="iconbtn" aria-label="Log out" title="Log out"
          onClick={() => window.confirm("Log out?") && signOut(auth)}>
          <Icon name="logout" />
        </button>
        <h2 className="grow">{me.username}</h2>
        <button className="iconbtn" aria-label="Find friends" onClick={() => searchBox.current.focus()}>
          <Icon name="compose" />
        </button>
      </header>

      <div className="scroll">
        <label className="search">
          <Icon name="search" size={22} />
          <input ref={searchBox} value={search} placeholder="Search friends by username"
            autoCapitalize="none" onChange={(e) => setSearch(e.target.value)} />
          {search && <button className="link" onClick={() => setSearch("")}>Clear</button>}
        </label>

        {search.trim() ? (
          <>
            {results === null && <p className="empty">Searching…</p>}
            {results?.length === 0 && <p className="empty">No one found.</p>}
            {results?.map((u) => (
              <div className="row" key={u.id}>
                <Avatar name={u.username} />
                <b className="grow">{u.username}</b>
                {action(u)}
              </div>
            ))}
          </>
        ) : (
          <>
            <StoriesRow me={me} friends={friends} notes={notes}
              onMyNote={() => setSheet({ type: "mine" })}
              onFriendNote={(friend, note) => setSheet({ type: "reply", friend, note })}
              onStory={() => setToast("Stories are coming soon ✨")} />

            <nav>
              {["messages", "friends", "requests"].map((t) => (
                <button key={t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>
                  {t[0].toUpperCase() + t.slice(1)}
                  {t === "requests" && incoming.length > 0 && ` (${incoming.length})`}
                </button>
              ))}
            </nav>

            {tab !== "requests" && sorted.length === 0 && (
              <p className="empty">No friends yet. Search a username above to add one.</p>
            )}

            {tab === "messages" && sorted.map((c) => (
              <button className={`row ${unread(c) ? "unread" : ""}`} key={c.id} onClick={() => setOpenId(c.id)}>
                <Avatar name={friendOf(c).username} />
                <div className="grow">
                  <div className="name">{friendOf(c).username}</div>
                  <div className="preview">
                    <span>{c.lastText ? `${c.lastFrom === me.uid ? "You: " : ""}${c.lastText}` : "Say hi 👋"}</span>
                    <span>&nbsp;· {ago(c.lastAt)}</span>
                  </div>
                </div>
                {unread(c) && <i className="dot" />}
              </button>
            ))}

            {tab === "friends" && [...sorted]
              .sort((a, b) => friendOf(a).username.localeCompare(friendOf(b).username))
              .map((c) => (
                <button className="row" key={c.id} onClick={() => setOpenId(c.id)}>
                  <Avatar name={friendOf(c).username} />
                  <b className="grow">{friendOf(c).username}</b>
                </button>
              ))}

            {tab === "requests" && (
              <>
                {incoming.length + outgoing.length === 0 && <p className="empty">No pending requests.</p>}
                {incoming.map((r) => (
                  <div className="row" key={r.id}>
                    <Avatar name={r.fromName} />
                    <b className="grow">{r.fromName}</b>
                    <button className="pill solid" onClick={() => accept(r)}>Accept</button>
                    <button className="pill" onClick={() => decline(r)}>Decline</button>
                  </div>
                ))}
                {outgoing.map((r) => (
                  <div className="row" key={r.id}>
                    <Avatar name={r.toName} />
                    <div className="grow"><b>{r.toName}</b><div className="muted">Request sent</div></div>
                    <button className="pill" onClick={() => decline(r)}>Cancel</button>
                  </div>
                ))}
              </>
            )}
          </>
        )}
      </div>

      {sheet?.type === "mine" && (
        <MyNoteSheet current={notes[me.uid]?.text || ""} onClose={() => setSheet(null)}
          onSave={(text) => {
            setDoc(doc(db, "notes", me.uid), { text, at: serverTimestamp() }).catch(onError);
            setSheet(null);
          }} />
      )}
      {sheet?.type === "reply" && (
        <ReplySheet friend={sheet.friend} note={sheet.note} onClose={() => setSheet(null)}
          onSend={(text) => {
            sendMessage(pairId(me.uid, sheet.friend.uid), me.uid, text, sheet.note).catch(onError);
            setSheet(null);
            setToast("Reply sent");
          }} />
      )}
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}

/* ───────────── Root ───────────── */
export default function App() {
  const [user, setUser] = useState(undefined); // undefined = still checking
  const [verified, setVerified] = useState(false);
  const [me, setMe] = useState(undefined); // undefined = loading, null = no username yet

  useEffect(() => {
    if (!configured) return;
    return onAuthStateChanged(auth, async (u) => {
      // Refresh an old login token if the email was verified since it was issued.
      if (u?.emailVerified) {
        try {
          const { claims } = await u.getIdTokenResult();
          if (!claims.email_verified) await u.getIdToken(true);
        } catch (err) { console.error(err); }
      }
      setMe(undefined);
      setVerified(!!u?.emailVerified);
      setUser(u);
    });
  }, []);

  // Load my profile once my email is verified.
  useEffect(() => {
    if (!user || !verified) return;
    return onSnapshot(doc(db, "users", user.uid), { includeMetadataChanges: true }, (snap) => {
      // Wait for the server to confirm, so a rejected username never opens the app.
      if (snap.metadata.hasPendingWrites) return;
      if (snap.exists()) setMe({ uid: user.uid, ...snap.data() });
      else if (!snap.metadata.fromCache) setMe(null);
    }, console.error);
  }, [user, verified]);

  let screen;
  if (!configured)
    screen = <p className="empty">Add your Firebase config at the top of App.jsx to start.</p>;
  else if (user === null) screen = <AuthScreen />;
  else if (user && !verified) screen = <VerifyScreen user={user} onVerified={() => setVerified(true)} />;
  else if (!user || me === undefined || (me && me.uid !== user.uid))
    screen = <p className="empty">Loading…</p>;
  else if (me === null) screen = <UsernameScreen key={user.uid} user={user} />;
  else screen = <Home key={me.uid} me={me} />;

  return (
    <div className="page">
      <style>{CSS}</style>
      <main className="phone">{screen}</main>
    </div>
  );
}

/* ───────────── Styles ───────────── */
const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#0f1115}
button,input{font:inherit;color:inherit}
button{border:0;background:none;cursor:pointer}
button:disabled{opacity:.55;cursor:default}
input{border:0;outline:0;background:none;min-width:0;font-size:16px}

.page{height:100vh;height:100dvh;display:grid;place-items:center;
  background:linear-gradient(45deg,#ffb000,#ff3d00 30%,#ff0069 65%,#c800c8)}
.phone{position:relative;width:min(100%,400px);height:min(100%,860px);background:#fff;
  border-radius:36px;overflow:hidden;display:flex;flex-direction:column}
@media(max-width:500px){.phone{width:100%;height:100%;border-radius:0}}

header{display:flex;align-items:center;gap:12px;padding:22px 18px 10px}
h2{font-size:22px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.grow{flex:1;min-width:0}
.muted{color:#737780;font-size:14px}
.empty{color:#737780;text-align:center;padding:40px 30px}
.iconbtn{display:grid;place-items:center}
.blue,.link{color:#0095f6}
.link{font-weight:600}
.scroll{flex:1;overflow-y:auto;padding-bottom:16px}

.search{display:flex;align-items:center;gap:10px;margin:6px 18px;padding:13px 16px;
  background:#f2f4f6;border-radius:30px;color:#737780}
.search input{flex:1;color:#0f1115}

.stories{display:flex;gap:14px;overflow-x:auto;padding:12px 16px 14px;scrollbar-width:none}
.story{flex:0 0 86px;display:flex;flex-direction:column;align-items:center;font-size:13px}
.story>span:last-child{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:6px}
.bubble{position:relative;z-index:1;flex:none;display:grid;place-items:center;max-width:100%;height:46px;
  margin-bottom:-10px;padding:0 10px;background:#fff;border-radius:18px;box-shadow:0 2px 12px #0002;
  font-size:12px;line-height:1.2}
.bubble span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.bubble.hidden{visibility:hidden}
.ring{position:relative;border-radius:50%}
.plus{position:absolute;right:0;bottom:2px;width:24px;height:24px;border-radius:50%;border:2px solid #fff;
  background:#0095f6;color:#fff;font-weight:700;line-height:19px}
.avatar{flex:none;border-radius:50%;display:grid;place-items:center;color:#fff;font-weight:600}

nav{display:flex;gap:10px;padding:6px 18px 10px}
nav button{flex:1;padding:12px 0;border-radius:12px;background:#f0f1f3;font-weight:600;font-size:14px}
nav button.active{background:#dcf1ff;color:#0095f6}

.row{display:flex;align-items:center;gap:14px;width:100%;padding:9px 18px;text-align:left}
.row.plain{padding:0 0 14px}
.name,.preview{font-size:15px}
.preview{display:flex;color:#737780;white-space:nowrap}
.preview span:first-child{overflow:hidden;text-overflow:ellipsis}
.unread .name,.unread .preview{color:#0f1115;font-weight:700}
.dot{width:10px;height:10px;border-radius:50%;background:#3349e8}
.pill{padding:8px 14px;border-radius:10px;background:#f0f1f3;font-weight:600;font-size:14px}
.pill.solid{background:#0095f6;color:#fff}

.messages{flex:1;overflow-y:auto;padding:12px 16px;display:flex;flex-direction:column;gap:6px}
.msg{display:flex;flex-direction:column;align-items:flex-start;max-width:78%}
.msg p{padding:10px 14px;background:#f0f1f3;border-radius:20px;white-space:pre-wrap;overflow-wrap:anywhere}
.msg.mine{align-self:flex-end;align-items:flex-end}
.msg.mine p{background:#3797f0;color:#fff}

.composer{display:flex;align-items:center;gap:8px;padding:12px 16px;background:#f2f4f6;border-radius:30px}
.composer input{flex:1}
.composer.bottom{margin:8px 14px 16px}
.emoji{font-size:22px}
.replyline{display:flex;align-items:center;gap:12px}
.overlay{position:absolute;inset:0;background:#000a;display:flex;align-items:flex-end;z-index:5}
.sheet{width:100%;background:#fff;border-radius:24px 24px 0 0;padding:22px 18px 26px}
.sheet>.muted{margin:4px 0 14px}
.toast{position:absolute;bottom:24px;left:50%;transform:translateX(-50%);width:max-content;max-width:90%;
  padding:10px 18px;border-radius:30px;background:#333e;color:#fff;font-size:14px;z-index:6}

.auth{margin:auto;width:100%;padding:32px;display:flex;flex-direction:column;gap:12px;text-align:center}
.auth h1{font-size:40px}
.auth input{padding:14px 16px;border-radius:12px;background:#f2f4f6}
.primary{padding:14px;border-radius:12px;background:#0095f6;color:#fff;font-weight:700}
.error{color:#d92d20;font-size:14px}
`;