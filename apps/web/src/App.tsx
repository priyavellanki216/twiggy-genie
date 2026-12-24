import { useState } from "react";

import {
  LoaderCircle,
} from "lucide-react";

import AuthPage from "./components/auth/AuthPage";

import AddressSetup from "./components/auth/AddressSetup";

import GenieDashboard from "./pages/GenieDashboard";

import {
  issueMcpToken,
  revokeMcpToken,
  logout,
} from "./api/auth";

import {
  getProfile,
} from "./api/commerce";

import type {
  AuthResult,
  CustomerDetails,
  McpTokenResult,
} from "./types/commerce";

import "./styles/auth.css";

function App() {
  const [session, setSession] =
    useState<AuthResult | null>(null);

  const [customer, setCustomer] =
    useState<CustomerDetails | null>(null);

  const [mcpSession, setMcpSession] =
    useState<McpTokenResult | null>(null);

  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  async function initializeSession(
    auth: AuthResult
  ) {
    setLoading(true);

    setError("");

    setSession(auth);

    try {
      const profile = await getProfile(
        auth.token
      );

      setCustomer(profile);

      if (profile.addresses.length > 0) {
        const mcp = await issueMcpToken(
          auth.token
        );

        if (!mcp?.token || !mcp.tokenId) {
          throw new Error(
            "The Genie session could not be created."
          );
        }

        setMcpSession(mcp);
      }
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to initialize your session."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleAddressComplete() {
    if (!session) {
      throw new Error(
        "Your session is unavailable."
      );
    }

    const profile = await getProfile(
      session.token
    );

    if (profile.addresses.length === 0) {
      throw new Error(
        "The delivery address could not be verified."
      );
    }

    const mcp = await issueMcpToken(
      session.token
    );

    if (!mcp?.token || !mcp.tokenId) {
      throw new Error(
        "Unable to initialize Genie."
      );
    }

    setCustomer(profile);

    setMcpSession(mcp);
  }

  async function handleLogout() {
    setLoading(true);

    try {
      if (session && mcpSession) {
        await revokeMcpToken(
          session.token,
          mcpSession.tokenId
        ).catch(() => {
          console.warn(
            "MCP session revocation failed."
          );
        });
      }

      if (session) {
        await logout(session.token)
          .catch(() => {
            console.warn(
              "Web session revocation failed."
            );
          });
      }
    } finally {
      setSession(null);

      setCustomer(null);

      setMcpSession(null);

      setError("");

      setLoading(false);
    }
  }

  if (loading) {
    return (
      <main className="setup-page">
        <section className="setup-card">
          <div className="setup-icon">
            <LoaderCircle
              size={30}
              className="spinner"
            />
          </div>

          <div className="auth-heading">
            <h2>Getting Genie ready</h2>

            <p>
              Preparing your personalised experience.
            </p>
          </div>
        </section>
      </main>
    );
  }

  if (!session) {
    return (
      <AuthPage
        onAuthenticated={(auth) => {
          void initializeSession(auth);
        }}
      />
    );
  }

  if (error) {
    return (
      <main className="setup-page">
        <section className="setup-card">
          <div className="auth-heading">
            <h2>Let's try again</h2>

            <p>{error}</p>
          </div>

          <div className="auth-form">
            <button
              type="button"
              className="primary-button"
              onClick={() => {
                void initializeSession(session);
              }}
            >
              Retry
            </button>

            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                void handleLogout();
              }}
            >
              Sign out
            </button>
          </div>
        </section>
      </main>
    );
  }

  if (
    customer &&
    customer.addresses.length === 0
  ) {
    return (
      <AddressSetup
        token={session.token}
        city={customer.profile.city}
        onComplete={handleAddressComplete}
        onLogout={() => {
          void handleLogout();
        }}
      />
    );
  }

  if (customer && mcpSession) {
    return (
      <GenieDashboard
        key={customer.id}
        customer={customer}
        webToken={session.token}
        mcpToken={mcpSession.token}
        onLogout={() => {
          void handleLogout();
        }}
      />
    );
  }

  return (
    <main className="setup-page">
      <p>Preparing your account...</p>
    </main>
  );
}

export default App;