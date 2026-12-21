export const CITY_CENTERS = {
  Bengaluru: {
    latitude: 12.9716,
    longitude: 77.5946,
  },

  Mumbai: {
    latitude: 19.0760,
    longitude: 72.8777,
  },

  Delhi: {
    latitude: 28.6139,
    longitude: 77.2090,
  },

  Hyderabad: {
    latitude: 17.3850,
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
} as const;

export type SupportedCity = keyof typeof CITY_CENTERS;