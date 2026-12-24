import { useState } from "react";

import type { FormEvent } from "react";

import {
  ArrowRight,
  LoaderCircle,
  MapPin,
} from "lucide-react";

import {
  createAddress,
} from "../../api/commerce";

interface AddressSetupProps {
  token: string;

  city: string;

  onComplete: () => Promise<void>;

  onLogout: () => void;
}

const CITY_CENTERS: Record<
  string,
  {
    latitude: number;
    longitude: number;
  }
> = {
  Bengaluru: {
    latitude: 12.9716,
    longitude: 77.5946,
  },

  Mumbai: {
    latitude: 19.076,
    longitude: 72.8777,
  },

  Delhi: {
    latitude: 28.6139,
    longitude: 77.209,
  },

  Hyderabad: {
    latitude: 17.385,
    longitude: 78.4867,
  },

  Chennai: {
    latitude: 13.0827,
    longitude: 80.2707,
  },

  Pune: {
    latitude: 18.5204,
    longitude: 73.8567,
  },
};

export default function AddressSetup({
  token,
  city,
  onComplete,
  onLogout,
}: AddressSetupProps) {
  const [label, setLabel] = useState("Home");

  const [addressLine, setAddressLine] =
    useState("");

  const [loading, setLoading] =
    useState(false);

  const [saved, setSaved] =
    useState(false);

  const [error, setError] =
    useState("");

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (loading) return;

    const location = CITY_CENTERS[city];

    if (!location) {
      setError("Unsupported delivery city.");
      return;
    }

    if (addressLine.trim().length < 5) {
      setError(
        "Please enter a complete delivery address."
      );

      return;
    }

    setLoading(true);

    setError("");

    try {
      if (!saved) {
        await createAddress(token, {
          label,

          addressLine: addressLine.trim(),

          city,

          latitude: location.latitude,

          longitude: location.longitude,
        });

        setSaved(true);
      }

      await onComplete();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to save your address."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="setup-page">
      <section className="setup-card">
        <div className="setup-icon">
          <MapPin size={30} />
        </div>

        <div className="auth-heading">
          <span className="auth-eyebrow">
            ONE LAST STEP
          </span>

          <h2>Where should we deliver?</h2>

          <p>
            Add your default delivery location
            to get started.
          </p>
        </div>

        <form
          className="auth-form"
          onSubmit={handleSubmit}
        >
          <label className="field">
            <span>Delivery city</span>

            <div className="input-shell">
              <MapPin size={18} />

              <input
                value={city}
                readOnly
              />
            </div>
          </label>

          <label className="field">
            <span>Address label</span>

            <div className="input-shell">
              <select
                value={label}
                disabled={saved}
                onChange={(event) =>
                  setLabel(event.target.value)
                }
              >
                <option value="Home">
                  Home
                </option>

                <option value="Work">
                  Work
                </option>

                <option value="Other">
                  Other
                </option>
              </select>
            </div>
          </label>

          <label className="field">
            <span>Delivery address</span>

            <textarea
              rows={4}
              value={addressLine}
              disabled={saved}
              placeholder="Example Apartment 101, Main Road"
              onChange={(event) =>
                setAddressLine(
                  event.target.value
                )
              }
              required
            />
          </label>

          <div className="info-box">
            This is a simulated delivery service.
            Delivery estimates use the selected
            city's centre coordinates. You can
            enter a fictional address.
          </div>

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
              <LoaderCircle
                size={19}
                className="spinner"
              />
            ) : (
              <>
                {saved
                  ? "Continue"
                  : "Save and continue"}

                <ArrowRight size={19} />
              </>
            )}
          </button>

          <button
            type="button"
            className="secondary-button"
            disabled={loading}
            onClick={onLogout}
          >
            Sign out
          </button>
        </form>
      </section>
    </main>
  );
}