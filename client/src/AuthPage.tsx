
import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  Gamepad2,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Sparkles,
  UserRound,
  Zap,
} from "lucide-react";
import { login, signup } from "./api/auth";
import "./AuthPage.css";

type AuthMode = "login" | "signup";

type AuthPageProps = {
  onContinue: (playerName: string) => void;
};

export default function AuthPage({ onContinue }: AuthPageProps) {
  const [mode, setMode] = useState<AuthMode>("login");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setMessage("");
    setError("");
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    setError("");
    setMessage("");

    if (!email.trim()) {
      setError("Please enter your email address.");
      return;
    }

    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    if (mode === "signup") {
      if (fullName.trim().length < 2) {
        setError("Please enter your full name.");
        return;
      }

      if (!/^[a-zA-Z0-9_]{3,20}$/.test(username.trim())) {
        setError("Username must be 3–20 characters.");
        return;
      }

      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    }

    setIsSubmitting(true);

    try {
      const result =
        mode === "signup"
          ? await signup({
              fullName: fullName.trim(),
              username: username.trim(),
              email: email.trim(),
              password,
            })
          : await login({
              email: email.trim(),
              password,
            });

      if (!result.success) {
        setError(result.message || "Authentication failed.");
        return;
      }

      if (!result.token || !result.user) {
        setError("Invalid response from server. Please try again.");
        return;
      }

      // Store the authentication token.
      if (rememberMe && mode === "login") {
        localStorage.setItem("unoverse_token", result.token);
        sessionStorage.removeItem("unoverse_token");
      } else {
        sessionStorage.setItem("unoverse_token", result.token);
        localStorage.removeItem("unoverse_token");
      }

      // Enter the game lobby.
      onContinue(result.user.fullName);

    } catch (err) {
      console.error("Authentication error:", err);

      setError(
        "Unable to connect to the server. Please check your connection."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-glow auth-glow-one" />
      <div className="auth-glow auth-glow-two" />
      <div className="auth-grid" />

      <header className="auth-header">
        <a className="auth-brand" href="/">
          <span className="brand-icon">
            <Gamepad2 size={25} />
          </span>

          <span>
            <strong>
              UNO<span>VERSE</span>
            </strong>
            <small>THE ULTIMATE CARD BATTLE</small>
          </span>
        </a>

        <div className="header-status">
          <span className="online-dot" />
          MULTIPLAYER ONLINE
        </div>
      </header>

      <section className="auth-layout">
        <div className="auth-showcase">
          <div className="showcase-tag">
            <Sparkles size={14} />
            THE NEXT LEVEL OF UNO
          </div>

          <h1>
            PLAY SMART.
            <br />
            <span>PLAY TO WIN.</span>
          </h1>

          <p className="showcase-description">
            Your cards. Your strategy. Your victory.
            Enter the universe where every move matters.
          </p>

          <div className="showcase-cards">
            <div className="playing-card card-red">
              <span>7</span>
              <small>UNO</small>
              <span>7</span>
            </div>

            <div className="playing-card card-blue">
              <span>+2</span>
              <small>UNO</small>
              <span>+2</span>
            </div>

            <div className="playing-card card-yellow">
              <span>↻</span>
              <small>UNO</small>
              <span>↻</span>
            </div>

            <div className="playing-card card-wild">
              <span>W</span>
              <small>WILD</small>
              <span>W</span>
            </div>
          </div>

          <div className="showcase-features">
            <div>
              <span className="feature-icon">
                <Zap size={17} />
              </span>
              <span>
                <strong>REAL-TIME</strong>
                <small>Live multiplayer</small>
              </span>
            </div>

            <div>
              <span className="feature-icon">
                <ShieldCheck size={17} />
              </span>
              <span>
                <strong>SECURE</strong>
                <small>Your account</small>
              </span>
            </div>

            <div>
              <span className="feature-icon">
                <Gamepad2 size={17} />
              </span>
              <span>
                <strong>12 PLAYERS</strong>
                <small>Battle together</small>
              </span>
            </div>
          </div>
        </div>

        <div className={`auth-card ${mode === "signup" ? "signup-mode" : "login-mode"}`}>
          <div className="auth-card-top">
            <div className="auth-symbol">
              {mode === "login" ? (
                <LockKeyhole size={24} />
              ) : (
                <Sparkles size={24} />
              )}
            </div>

            <span className="auth-step">
              {mode === "login" ? "WELCOME BACK" : "JOIN THE UNIVERSE"}
            </span>
          </div>

          <h2>
            {mode === "login" ? "Welcome back." : "Create account."}
          </h2>

          <p className="auth-subtitle">
            {mode === "login"
              ? "Your next victory is waiting for you."
              : "Create your player identity and join the battle."}
          </p>

          <div className="auth-tabs">
            <button
              type="button"
              className={mode === "login" ? "active" : ""}
              onClick={() => switchMode("login")}
              disabled={isSubmitting}
            >
              Login
            </button>

            <button
              type="button"
              className={mode === "signup" ? "active" : ""}
              onClick={() => switchMode("signup")}
              disabled={isSubmitting}
            >
              Sign up
            </button>
          </div>

          <form onSubmit={handleSubmit} className="auth-form">
            {mode === "signup" && (
              <>
                <label htmlFor="fullName">FULL NAME</label>

                <div className="auth-input-wrap">
                  <UserRound size={18} />
                  <input
                    id="fullName"
                    type="text"
                    placeholder="Enter your full name"
                    value={fullName}
                    onChange={(event) =>
                      setFullName(event.target.value)
                    }
                    autoComplete="name"
                    required
                  />
                </div>

                <label htmlFor="username">USERNAME</label>

                <div className="auth-input-wrap">
                  <span className="username-prefix">@</span>
                  <input
                    id="username"
                    type="text"
                    placeholder="Choose a username"
                    value={username}
                    onChange={(event) =>
                      setUsername(event.target.value)
                    }
                    autoComplete="username"
                    minLength={3}
                    maxLength={20}
                    required
                  />
                </div>
              </>
            )}

            <label htmlFor="email">EMAIL ADDRESS</label>

            <div className="auth-input-wrap">
              <Mail size={18} />
              <input
                id="email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                required
              />
            </div>

            <div className="auth-label-row">
              <label htmlFor="password">PASSWORD</label>

              {mode === "login" && (
                <button
                  type="button"
                  className="forgot-button"
                  onClick={() =>
                    setMessage("Password recovery will be added later.")
                  }
                >
                  Forgot password?
                </button>
              )}
            </div>

            <div className="auth-input-wrap">
              <LockKeyhole size={18} />

              <input
                id="password"
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={
                  mode === "login"
                    ? "current-password"
                    : "new-password"
                }
                required
              />

              <button
                type="button"
                className="eye-button"
                onClick={() =>
                  setShowPassword((previous) => !previous)
                }
                aria-label="Toggle password visibility"
              >
                {showPassword ? (
                  <EyeOff size={18} />
                ) : (
                  <Eye size={18} />
                )}
              </button>
            </div>

            {mode === "signup" && (
              <>
                <label htmlFor="confirmPassword">
                  CONFIRM PASSWORD
                </label>

                <div className="auth-input-wrap">
                  <LockKeyhole size={18} />

                  <input
                    id="confirmPassword"
                    type={
                      showConfirmPassword ? "text" : "password"
                    }
                    placeholder="Enter password again"
                    value={confirmPassword}
                    onChange={(event) =>
                      setConfirmPassword(event.target.value)
                    }
                    autoComplete="new-password"
                    required
                  />

                  <button
                    type="button"
                    className="eye-button"
                    onClick={() =>
                      setShowConfirmPassword((previous) => !previous)
                    }
                    aria-label="Toggle confirm password visibility"
                  >
                    {showConfirmPassword ? (
                      <EyeOff size={18} />
                    ) : (
                      <Eye size={18} />
                    )}
                  </button>
                </div>
              </>
            )}

            {mode === "login" && (
              <label className="remember-row">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(event) =>
                    setRememberMe(event.target.checked)
                  }
                />
                <span>Remember me</span>
              </label>
            )}

            {error && (
              <div className="auth-feedback error">
                {error}
              </div>
            )}

            {message && (
              <div className="auth-feedback success">
                {message}
              </div>
            )}

            <button
              type="submit"
              className="auth-submit"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? "PLEASE WAIT..."
                : mode === "login"
                  ? "ENTER UNOVERSE"
                  : "CREATE ACCOUNT"}

              {!isSubmitting && <ArrowRight size={19} />}
            </button>
          </form>

          <div className="auth-switch">
            {mode === "login" ? (
              <>
                New to UNOVERSE?
                <button
                  type="button"
                  onClick={() => switchMode("signup")}
                  disabled={isSubmitting}
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  disabled={isSubmitting}
                >
                  Login
                </button>
              </>
            )}
          </div>

          <div className="auth-secure-note">
            <ShieldCheck size={14} />
            SECURE PLAYER AUTHENTICATION
          </div>
        </div>
      </section>

      <footer className="auth-footer">
        <span>© 2026 UNOVERSE</span>
        <span>BUILT FOR THE NEXT GENERATION OF PLAYERS</span>
      </footer>
    </main>
  );
}
