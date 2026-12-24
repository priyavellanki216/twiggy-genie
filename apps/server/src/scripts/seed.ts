import { readFile } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { config } from "dotenv";
import { z } from "zod";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";

// =====================================================
// DATABASE SELECTION
// =====================================================

// Cloud seeding requires an explicit command-line flag.

const cloudMode =
  process.argv.includes("--cloud");

function resolveDatabaseUrl(): URL {
  if (cloudMode) {
    config({
      path: ".env.cloud",
      quiet: true,
      override: true,
    });

    const connectionString =
      process.env.CLOUD_DATABASE_URL;

    if (!connectionString) {
      throw new Error(
        "CLOUD_DATABASE_URL is missing."
      );
    }

    const cloudUrl = new URL(
      connectionString
    );

    if (
      !cloudUrl.hostname.endsWith(
        ".neon.tech"
      )
    ) {
      throw new Error(
        "Expected a Neon database hostname."
      );
    }

    if (
      cloudUrl.hostname.includes(
        "-pooler."
      )
    ) {
      throw new Error(
        "Cloud seeding requires a direct connection."
      );
    }

    if (
      cloudUrl.pathname !== "/neondb"
    ) {
      throw new Error(
        "Unexpected cloud database."
      );
    }

    if (
      cloudUrl.username !== "neondb_owner"
    ) {
      throw new Error(
        "Expected the Neon database owner."
      );
    }

    if (
      cloudUrl.searchParams.get("sslmode")
        !== "verify-full"
    ) {
      throw new Error(
        "Cloud TLS verification is required."
      );
    }

    console.log(
      "Database target: NEON CLOUD"
    );

    return cloudUrl;
  }

  // Preserve local development seeding.

  config({
    path: ".env.migrate",
    quiet: true,
  });

  const password =
    process.env.MIGRATION_PASSWORD;

  if (!password) {
    throw new Error(
      "MIGRATION_PASSWORD is missing."
    );
  }

  const localUrl = new URL(
    "postgresql://twiggy_migrator@127.0.0.1:5433/twiggy_genie"
  );

  localUrl.password = password;

  console.log(
    "Database target: LOCAL POSTGRESQL"
  );

  return localUrl;
}

const databaseUrl =
  resolveDatabaseUrl();

const adapter = new PrismaPg({
  connectionString:
    databaseUrl.toString(),

  connectionTimeoutMillis:
    cloudMode ? 30000 : 5000,

  max: 5,

  idleTimeoutMillis: 30000,
});

const prisma = new PrismaClient({
  adapter,
});

// Resolve dataset location from the server workspace.
const datasetPath = path.resolve(
  process.cwd(),
  "../../data/raw/twiggy_genie_v1"
);

// Validate restaurant input.
const restaurantSchema = z.object({
  id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1),
  city: z.string().min(1),
  cuisine: z.string().min(1),
  description: z.string(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  rating: z.number().min(0).max(5),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

// Validate dish input.
const dishSchema = z.object({
  id: z.string().regex(/^D\d{4}$/),
  restaurant_id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string().min(1)),
  price: z.number().int().nonnegative(),
  prep_minutes: z.number().int().nonnegative(),
  rating: z.number().min(0).max(5),
});

async function readJson(fileName: string): Promise<unknown> {
  const filePath = path.join(datasetPath, fileName);
  const content = await readFile(filePath, "utf8");

  return JSON.parse(content);
}

function verifyRecords<T extends { id: string }>(
  expected: T[],
  actual: T[],
  label: string
): void {
  if (expected.length !== actual.length) {
    throw new Error(`${label} record count mismatch.`);
  }

  const actualById = new Map(
    actual.map((record) => [record.id, record])
  );

  for (const record of expected) {
    const storedRecord = actualById.get(record.id);

    if (!storedRecord || !isDeepStrictEqual(record, storedRecord)) {
      throw new Error(`${label} verification failed for ${record.id}`);
    }
  }
}

async function main(): Promise<void> {
  console.log("====================================");
  console.log("Twiggy Genie Database Seeding");
  console.log("====================================");

  console.log("Reading official dataset...");

  const restaurantInput = z
    .array(restaurantSchema)
    .length(120)
    .parse(await readJson("restaurants.json"));

  const dishInput = z
    .array(dishSchema)
    .length(3000)
    .parse(await readJson("dishes.json"));

  console.log(`Restaurants loaded: ${restaurantInput.length}`);
  console.log(`Dishes loaded: ${dishInput.length}`);

  // Verify unique IDs and restaurant references.
  const restaurantIds = new Set(
    restaurantInput.map((restaurant) => restaurant.id)
  );

  const dishIds = new Set(
    dishInput.map((dish) => dish.id)
  );

  if (restaurantIds.size !== restaurantInput.length) {
    throw new Error("Duplicate restaurant IDs detected.");
  }

  if (dishIds.size !== dishInput.length) {
    throw new Error("Duplicate dish IDs detected.");
  }

  for (const dish of dishInput) {
    if (!restaurantIds.has(dish.restaurant_id)) {
      throw new Error(`Invalid restaurant for ${dish.id}`);
    }

    if (dish.jain_friendly && dish.veg_type !== "veg") {
      throw new Error(`Invalid Jain classification for ${dish.id}`);
    }
  }

  console.log("Dataset validation passed.");

  // Map dataset fields to Prisma model fields.
  const restaurants = restaurantInput.map((restaurant) => ({
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    description: restaurant.description,
    lat: restaurant.lat,
    lng: restaurant.lng,
    rating: restaurant.rating,
    openHours: restaurant.open_hours,
    isOpen: restaurant.is_open,
    priceBand: restaurant.price_band,
  }));

  const dishes = dishInput.map((dish) => ({
    id: dish.id,
    restaurantId: dish.restaurant_id,
    name: dish.name,
    vegType: dish.veg_type,
    jainFriendly: dish.jain_friendly,
    spiceLevel: dish.spice_level,
    allergens: dish.allergens,
    price: dish.price,
    prepMinutes: dish.prep_minutes,
    rating: dish.rating,
  }));

  console.log("Starting database transaction...");

  const result = await prisma.$transaction(
    async (tx) => {
      const restaurantResult = await tx.restaurant.createMany({
        data: restaurants,
        skipDuplicates: true,
      });

      let insertedDishes = 0;

      // Insert dishes in manageable batches.
      const batchSize = 500;

      for (let i = 0; i < dishes.length; i += batchSize) {
        const batch = dishes.slice(i, i + batchSize);

        const batchResult = await tx.dish.createMany({
          data: batch,
          skipDuplicates: true,
        });

        insertedDishes += batchResult.count;

        console.log(
          `Processed dishes: ${Math.min(i + batchSize, dishes.length)}/${dishes.length}`
        );
      }

      // Verify persisted values before committing.
      const storedRestaurants = await tx.restaurant.findMany();
      const storedDishes = await tx.dish.findMany();

      verifyRecords(restaurants, storedRestaurants, "Restaurant");
      verifyRecords(dishes, storedDishes, "Dish");

      return {
        insertedRestaurants: restaurantResult.count,
        insertedDishes,
        totalRestaurants: storedRestaurants.length,
        totalDishes: storedDishes.length,
      };
    },
    {
      maxWait: 10000,
      timeout: 120000,
    }
  );

  console.log("====================================");
  console.log("Database seeding successful!");
  console.log("====================================");
  console.table(result);
}

main()
  .catch((error: unknown) => {
    console.error("Database seeding failed.");

    if (error instanceof z.ZodError) {
      console.error(error.issues.slice(0, 5));
    } else if (error instanceof Error) {
      console.error(error.name);

      if ("code" in error) {
        console.error("Error code:", error.code);
      }

      if (error.name === "Error") {
        console.error(error.message);
      }
    }

    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
