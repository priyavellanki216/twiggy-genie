export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface DeliveryEstimate {
  distanceKm: number;
  estimatedRoadDistanceKm: number;
  travelMinutes: number;
  prepMinutes: number;
  totalMinutes: number;
}

const EARTH_RADIUS_KM = 6371;

const DELIVERY_CONFIG = {
  averageSpeedKmh: 25,
  roadDistanceMultiplier: 1.25,
} as const;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function validateCoordinates(
  coordinates: Coordinates
): void {
  const { latitude, longitude } = coordinates;

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new Error("Invalid geographical coordinates.");
  }
}

export function calculateDistanceKm(
  origin: Coordinates,
  destination: Coordinates
): number {
  validateCoordinates(origin);
  validateCoordinates(destination);

  const latitudeDifference = toRadians(
    destination.latitude - origin.latitude
  );

  const longitudeDifference = toRadians(
    destination.longitude - origin.longitude
  );

  const latitude1 = toRadians(origin.latitude);
  const latitude2 = toRadians(destination.latitude);

  const a =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(latitude1) *
      Math.cos(latitude2) *
      Math.sin(longitudeDifference / 2) ** 2;

  const safeA = Math.min(1, Math.max(0, a));

  const c =
    2 * Math.atan2(
      Math.sqrt(safeA),
      Math.sqrt(1 - safeA)
    );

  return EARTH_RADIUS_KM * c;
}

export function calculateDeliveryETA(
  restaurant: Coordinates,
  customer: Coordinates,
  prepMinutes: number
): DeliveryEstimate {
  if (
    !Number.isSafeInteger(prepMinutes) ||
    prepMinutes < 0
  ) {
    throw new Error("Invalid preparation time.");
  }

  const distanceKm = calculateDistanceKm(
    restaurant,
    customer
  );

  const estimatedRoadDistanceKm =
    distanceKm *
    DELIVERY_CONFIG.roadDistanceMultiplier;

  const travelMinutes = Math.ceil(
    (estimatedRoadDistanceKm /
      DELIVERY_CONFIG.averageSpeedKmh) *
      60
  );

  return {
    distanceKm: Number(distanceKm.toFixed(2)),

    estimatedRoadDistanceKm: Number(
      estimatedRoadDistanceKm.toFixed(2)
    ),

    travelMinutes,
    prepMinutes,

    totalMinutes: prepMinutes + travelMinutes,
  };
}