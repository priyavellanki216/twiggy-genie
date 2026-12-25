import { useState } from "react";

import type { FormEvent } from "react";

import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
  MapPin,
  Sparkles,
  UserRound,
  Utensils,
} from "lucide-react";

import {
  login,
  signup,
} from "../../api/auth";

import type {
  AuthResult,
  Diet,
} from "../../types/commerce";

import "../../styles/auth.css";

const CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
];

const DIETS: {
  id: Diet;
  label: string;
  icon: string;
}[] = [
  {
    id: "veg",
    label: "Vegetarian",
    icon: "🥗",
  },
  {
    id: "jain",
    label: "Jain",
    icon: "🌿",
  },
  {
    id: "eggetarian",
    label: "Eggetarian",
    icon: "🥚",
  },
  {
    id: "nonveg",
    label: "Non-vegetarian",
    icon: "🍗",
  },
];

const ALLERGENS = [
  { id: "peanut", label: "Peanut" },
  { id: "dairy", label: "Dairy" },
  { id: "gluten", label: "Gluten" },
  { id: "egg", label: "Egg" },
  { id: "soy", label: "Soy" },
  { id: "tree_nut", label: "Tree nuts" },
  { id: "shellfish", label: "Shellfish" },
];

interface AuthPageProps {
  onAuthenticated: (
    session: AuthResult
  ) => void;
}

export default function AuthPage({
  onAuthenticated,
}: AuthPageProps) {
  const [mode, setMode] = useState<
    "login" | "signup"
  >("login");

  const [step, setStep] = useState(1);

  const [name, setName] = useState("");

  const [email, setEmail] = useState("");

  const [password, setPassword] = useState("");

  const [showPassword, setShowPassword] =
    useState(false);

  const [city, setCity] =
    useState("Bengaluru");

  const [diet, setDiet] =
    useState<Diet>("veg");

  const [allergens, setAllergens] =
    useState<string[]>([]);

  const [budget, setBudget] = useState("500");

  const [loading, setLoading] =
    useState(false);

  const [error, setError] = useState("");

  const isSignup = mode === "signup";

  function switchMode() {
    if (loading) return;

    setMode(
      isSignup ? "login" : "signup"
    );

    setStep(1);

    setError("");

    setPassword("");

    setShowPassword(false);
  }

  function toggleAllergen(id: string) {
    setAllergens((current) =>
      current.includes(id)
        ? current.filter(
            (value) => value !== id
          )
        : [...current, id]
    );
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (loading) return;

    setError("");

    if (isSignup && step === 1) {
      if (name.trim().length < 2) {
        setError("Please enter your full name.");
        return;
      }

      if (password.length < 15 || password.length > 128) {
        setError(
          "Use between 15 and 128 characters for your password."
        );

        return;
      }

      setStep(2);

      return;
    }

    const amount = Number(budget);

    if (
      isSignup &&
      (!Number.isInteger(amount) ||
        amount <= 0)
    ) {
      setError(
        "Please enter a valid budget."
      );

      return;
    }

    setLoading(true);

    try {
      const result = isSignup
        ? await signup({
            name: name.trim(),

            email: email.trim().toLowerCase(),

            password,

            profile: {
              city,
              diet,
              allergens,
              budget: amount,
            },
          })
        : await login({
            email: email.trim().toLowerCase(),

            password,
          });

      if (!result?.token) {
        throw new Error(
          "Authentication could not be verified."
        );
      }

      setPassword("");

      onAuthenticated(result);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-layout">
      <section className="auth-hero">
        <div className="brand">
          <div className="brand-icon">
            <Utensils size={23} />
          </div>

          <span>
            twiggy
            <strong> genie</strong>
          </span>
        </div>

        <div className="hero-content">
          <div className="hero-badge">
            <Sparkles size={16} />
            Your AI food assistant
          </div>

          <h1>
            Good food,
            <br />
            <em>just ask.</em>
          </h1>

          <p>
            Tell Genie what you're craving.
            Find delicious food that fits your
            taste, preferences and budget.
          </p>

          <div className="hero-demo">
            <div className="demo-question">
              Something spicy under ₹300,
              vegetarian and no peanuts.
            </div>

            <div className="demo-answer">
              <div className="demo-avatar">
                <Sparkles size={19} />
              </div>

              <div>
                <strong>
                  How about a masala dosa?
                </strong>

                <p>
                  I'll check the menu, your
                  preferences and delivery time.
                </p>
              </div>
            </div>
          </div>

          <div className="hero-stats">
            <div>
              <strong>120</strong>
              <span>Restaurants</span>
            </div>

            <div>
              <strong>3,000</strong>
              <span>Dishes</span>
            </div>

            <div>
              <strong>6</strong>
              <span>Cities</span>
            </div>
          </div>
        </div>

        <div className="hero-footer">
          Personalised food discovery with Twiggy.
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <div className="mobile-brand">
            <div className="brand-icon">
              <Utensils size={22} />
            </div>

            <strong>Twiggy Genie</strong>
          </div>

          <div className="auth-heading">
            <span className="auth-eyebrow">
              {isSignup
                ? "JOIN TWIGGY"
                : "WELCOME BACK"}
            </span>

            <h2>
              {isSignup
                ? step === 1
                  ? "Create your account"
                  : "Your food preferences"
                : "Sign in to Genie"}
            </h2>

            <p>
              {isSignup
                ? step === 1
                  ? "Let's get to know you."
                  : "Help Genie find food that suits you."
                : "Your next favourite meal is waiting."}
            </p>
          </div>

          {isSignup && (
            <div className="progress-bar">
              <span className="active" />

              <span
                className={
                  step === 2 ? "active" : ""
                }
              />
            </div>
          )}

          <form
            className="auth-form"
            onSubmit={handleSubmit}
          >
            {step === 1 && (
              <>
                {isSignup && (
                  <label className="field">
                    <span>Full name</span>

                    <div className="input-shell">
                      <UserRound size={19} />

                      <input
                        type="text"
                        placeholder="Enter your name"
                        value={name}
                        onChange={(event) =>
                          setName(
                            event.target.value
                          )
                        }
                        autoComplete="name"
                        required
                      />
                    </div>
                  </label>
                )}

                <label className="field">
                  <span>Email address</span>

                  <div className="input-shell">
                    <Mail size={19} />

                    <input
                      type="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(event) =>
                        setEmail(
                          event.target.value
                        )
                      }
                      autoComplete="email"
                      required
                    />
                  </div>
                </label>

                <label className="field">
                  <span>Password</span>

                  <div className="input-shell">
                    <LockKeyhole size={19} />

                    <input
                      type={
                        showPassword
                          ? "text"
                          : "password"
                      }
                      placeholder="Enter your password"
                      value={password}
                      onChange={(event) =>
                        setPassword(
                          event.target.value
                        )
                      }
                      autoComplete={
                        isSignup
                          ? "new-password"
                          : "current-password"
                      }
                      required
                    />

                    <button
                      type="button"
                      className="icon-button"
                      aria-label={
                        showPassword
                          ? "Hide password"
                          : "Show password"
                      }
                      onClick={() =>
                        setShowPassword(
                          !showPassword
                        )
                      }
                    >
                      {showPassword
                        ? <EyeOff size={19} />
                        : <Eye size={19} />}
                    </button>
                  </div>
                </label>
              </>
            )}

            {isSignup && step === 2 && (
              <>
                <label className="field">
                  <span>Your city</span>

                  <div className="input-shell">
                    <MapPin size={19} />

                    <select
                      value={city}
                      onChange={(event) =>
                        setCity(
                          event.target.value
                        )
                      }
                    >
                      {CITIES.map((item) => (
                        <option
                          key={item}
                          value={item}
                        >
                          {item}
                        </option>
                      ))}
                    </select>
                  </div>
                </label>

                <div className="field">
                  <span>Dietary preference</span>

                  <div className="diet-grid">
                    {DIETS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={
                          diet === item.id
                        }
                        className={
                          diet === item.id
                            ? "diet-option selected"
                            : "diet-option"
                        }
                        onClick={() =>
                          setDiet(item.id)
                        }
                      >
                        <span>{item.icon}</span>

                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="field">
                  <span>Food allergies</span>

                  <small>
                    Select all that apply.
                  </small>

                  <div className="allergen-grid">
                    {ALLERGENS.map((item) => {
                      const selected =
                        allergens.includes(
                          item.id
                        );

                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={selected}
                          className={
                            selected
                              ? "allergen-chip selected"
                              : "allergen-chip"
                          }
                          onClick={() =>
                            toggleAllergen(
                              item.id
                            )
                          }
                        >
                          {selected && (
                            <Check size={14} />
                          )}

                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="field">
                  <span>
                    Default budget per order
                  </span>

                  <div className="input-shell">
                    <strong>₹</strong>

                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={budget}
                      onChange={(event) =>
                        setBudget(
                          event.target.value
                        )
                      }
                      required
                    />
                  </div>
                </label>
              </>
            )}

            {error && (
              <div
                className="form-error"
                role="alert"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              className="primary-button"
              disabled={loading}
            >
              {loading ? (
                <>
                  <LoaderCircle
                    size={19}
                    className="spinner"
                  />

                  Please wait
                </>
              ) : (
                <>
                  {isSignup
                    ? step === 1
                      ? "Continue"
                      : "Create account"
                    : "Sign in"}

                  <ArrowRight size={19} />
                </>
              )}
            </button>

            {isSignup && step === 2 && (
              <button
                type="button"
                className="secondary-button"
                disabled={loading}
                onClick={() => {
                  setStep(1);
                  setError("");
                }}
              >
                Back
              </button>
            )}
          </form>

          <div className="auth-switch">
            {isSignup
              ? "Already have an account?"
              : "New to Twiggy Genie?"}

            <button
              type="button"
              onClick={switchMode}
              disabled={loading}
            >
              {isSignup
                ? "Sign in"
                : "Create account"}
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}