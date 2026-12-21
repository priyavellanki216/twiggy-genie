import test from "node:test";
import assert from "node:assert/strict";

import {
  calculateDistanceKm,
  calculateDeliveryETA,
} from "../dist/lib/delivery.js";

const customer = {
  latitude: 12.9716,
  longitude: 77.5946,
};

const restaurant = {
  latitude: 13.04221,
  longitude: 77.61355,
};

test("Identical locations have zero distance", () => {
  const distance = calculateDistanceKm(
    customer,
    customer
  );

  assert.equal(distance, 0);
});

test("Different locations have positive distance", () => {
  const distance = calculateDistanceKm(
    restaurant,
    customer
  );

  assert.ok(distance > 0);
});

test("Distance calculation is symmetric", () => {
  const forward = calculateDistanceKm(
    restaurant,
    customer
  );

  const reverse = calculateDistanceKm(
    customer,
    restaurant
  );

  assert.ok(Math.abs(forward - reverse) < 0.000001);
});

test("One degree at equator is approximately 111.2 km", () => {
  const distance = calculateDistanceKm(
    { latitude: 0, longitude: 0 },
    { latitude: 0, longitude: 1 }
  );

  assert.ok(Math.abs(distance - 111.195) < 0.01);
});

test("Travel time is zero at same location", () => {
  const result = calculateDeliveryETA(
    customer,
    customer,
    15
  );

  assert.equal(result.travelMinutes, 0);
  assert.equal(result.totalMinutes, 15);
});

test("ETA includes preparation and travel time", () => {
  const result = calculateDeliveryETA(
    restaurant,
    customer,
    20
  );

  assert.equal(
    result.totalMinutes,
    result.travelMinutes + 20
  );
});

test("Longer preparation increases ETA correctly", () => {
  const first = calculateDeliveryETA(
    restaurant,
    customer,
    10
  );

  const second = calculateDeliveryETA(
    restaurant,
    customer,
    25
  );

  assert.equal(
    second.totalMinutes - first.totalMinutes,
    15
  );
});

test("Greater distance increases travel time", () => {
  const near = calculateDeliveryETA(
    { latitude: 12.972, longitude: 77.595 },
    customer,
    10
  );

  const far = calculateDeliveryETA(
    { latitude: 13.1, longitude: 77.7 },
    customer,
    10
  );

  assert.ok(far.travelMinutes > near.travelMinutes);
});

test("Invalid latitude is rejected", () => {
  assert.throws(() =>
    calculateDistanceKm(
      { latitude: 100, longitude: 77 },
      customer
    )
  );
});

test("Invalid longitude is rejected", () => {
  assert.throws(() =>
    calculateDistanceKm(
      { latitude: 12, longitude: 200 },
      customer
    )
  );
});

test("Negative preparation time is rejected", () => {
  assert.throws(() =>
    calculateDeliveryETA(
      restaurant,
      customer,
      -10
    )
  );
});

test("Invalid numeric coordinates are rejected", () => {
  assert.throws(() =>
    calculateDistanceKm(
      { latitude: NaN, longitude: 77 },
      customer
    )
  );
});

test("R001 and D0001 produce a consistent ETA", () => {
  const estimate = calculateDeliveryETA(
    restaurant,
    customer,
    10
  );

  assert.equal(estimate.travelMinutes, 25);
  assert.equal(estimate.totalMinutes, 35);
});