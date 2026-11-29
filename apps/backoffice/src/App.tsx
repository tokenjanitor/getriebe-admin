import { Field } from "@base-ui/react/field";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { ApiError, login, logout, problems } from "./api.js";
import { Instance } from "./Instance.js";
import {
  ActivityList,
  Dashboard,
  InstanceList,
  ProblemList,
} from "./Operations.js";
import { type AuthFailure, handleAuth } from "./resources.js";
import { href, readRoute } from "./routes.js";

type Screen = "loading" | "login" | "forbidden" | "ready" | "error";

const pages = [
  { path: "dashboard", label: "Dashboard" },
  { path: "instances", label: "Instances" },
  { path: "activities", label: "Activities" },
  { path: "problems", label: "Problems" },
] as const;

export function App() {
  const [screen, setScreen] = useState<Screen>("loading");
  const [hash, setHash] = useState(() => location.hash);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const session = useRef(0);
  const route = readRoute(hash);

  useEffect(() => {
    const changed = () => setHash(location.hash);
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);

  const onAuth = useCallback<AuthFailure>((status) => {
    session.current += 1;
    setBusy(false);
    setPassword("");
    setScreen(status === 403 ? "forbidden" : "login");
  }, []);

  const probe = useCallback(async () => {
    const started = session.current;
    try {
      await problems();
      if (session.current === started) setScreen("ready");
    } catch (error) {
      if (session.current === started && !handleAuth(error, onAuth))
        setScreen("error");
    }
  }, [onAuth]);

  useEffect(() => {
    void probe();
    return () => {
      session.current += 1;
    };
  }, [probe]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const started = ++session.current;
    setBusy(true);
    setMessage("");
    try {
      await login(username, password);
      if (session.current !== started) return;
      setPassword("");
      await probe();
    } catch (error) {
      if (session.current !== started) return;
      setMessage(
        error instanceof ApiError && error.status === 401
          ? "Sign in failed. Check your username and password."
          : "Could not sign in. Check the connection and try again.",
      );
    } finally {
      if (session.current === started) setBusy(false);
    }
  }

  async function signOut() {
    const started = ++session.current;
    setScreen("login");
    setBusy(true);
    setPassword("");
    setMessage("");
    location.hash = href("dashboard");
    try {
      await logout();
      if (session.current === started) setUsername("");
    } catch {
      if (session.current === started)
        setMessage(
          "Could not sign out on the server. Reload to check the session.",
        );
    } finally {
      if (session.current === started) setBusy(false);
    }
  }

  function readyPage() {
    switch (route.view) {
      case "dashboard":
        return <Dashboard onAuth={onAuth} />;
      case "problems":
        return <ProblemList onAuth={onAuth} />;
      case "instances":
        return (
          <InstanceList
            key={hash}
            modelId={route.modelId}
            status={route.status}
            onAuth={onAuth}
          />
        );
      case "activities":
        return (
          <ActivityList key={hash} filters={route.filters} onAuth={onAuth} />
        );
      case "instance":
        return (
          <Instance
            key={route.id}
            id={route.id}
            element={route.element}
            executionId={route.execution}
            onAuth={onAuth}
          />
        );
    }
  }

  return (
    <main className="shell">
      <header className="masthead">
        <a className="brand" href={href("dashboard")}>
          Getriebe <span>Admin</span>
        </a>
        {(screen === "ready" || screen === "forbidden") && (
          <button
            className="header-button"
            type="button"
            disabled={busy}
            onClick={() => void signOut()}
          >
            Sign out
          </button>
        )}
      </header>
      <div className="workspace" data-session={screen}>
        {screen === "ready" && (
          <nav aria-label="Administration">
            {pages.map(({ path, label }) => (
              <a
                key={path}
                href={href(path)}
                aria-current={
                  route.view === path ||
                  (path === "instances" && route.view === "instance")
                    ? "page"
                    : undefined
                }
              >
                {label}
              </a>
            ))}
          </nav>
        )}
        <section className="content">
          {message && (
            <p className="notice notice-error" role="alert">
              {message}
            </p>
          )}
          {screen === "loading" && <p role="status">Checking your session…</p>}
          {screen === "error" && (
            <div className="flow">
              <p role="alert">Could not connect to Getriebe.</p>
              <button
                className="button"
                type="button"
                onClick={() => void probe()}
              >
                Try again
              </button>
            </div>
          )}
          {screen === "forbidden" && (
            <div className="empty">
              <h1>Administrator access required</h1>
              <p>Sign out to switch to an administrator account.</p>
            </div>
          )}
          {screen === "login" && (
            <form
              className="login flow"
              onSubmit={(event) => void signIn(event)}
            >
              <h1>Sign in</h1>
              <Field.Root className="field">
                <Field.Label>Username</Field.Label>
                <Field.Control
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoComplete="username"
                  required
                />
              </Field.Root>
              <Field.Root className="field">
                <Field.Label>Password</Field.Label>
                <Field.Control
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </Field.Root>
              <button className="button" type="submit" disabled={busy}>
                Sign in
              </button>
            </form>
          )}
          {screen === "ready" && readyPage()}
        </section>
      </div>
    </main>
  );
}
