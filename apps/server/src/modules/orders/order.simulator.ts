import { prisma } from "../../lib/prisma.js";

import type {
  OrderStatus,
} from "../../generated/prisma/client.js";

interface StatusTransition {
  nextStatus: OrderStatus;
  message: string;
  nextDelayMs: number | null;
}

const transitions: Partial<
  Record<OrderStatus, StatusTransition>
> = {
  PLACED: {
    nextStatus: "ACCEPTED",
    message: "The restaurant accepted your order.",
    nextDelayMs: 30_000,
  },

  ACCEPTED: {
    nextStatus: "PREPARING",
    message: "The restaurant is preparing your food.",
    nextDelayMs: 45_000,
  },

  PREPARING: {
    nextStatus: "OUT_FOR_DELIVERY",
    message: "Your order is out for delivery.",
    nextDelayMs: 30_000,
  },

  OUT_FOR_DELIVERY: {
    nextStatus: "DELIVERED",
    message: "Your order has been delivered.",
    nextDelayMs: null,
  },
};

const POLL_INTERVAL_MS = 5000;

let simulatorTimer: NodeJS.Timeout | undefined;

let running = false;

// Process orders whose next scheduled transition is due.
export async function processDueOrders(): Promise<number> {
  const now = new Date();

  const dueOrders = await prisma.order.findMany({
    where: {
      status: {
        in: [
          "PLACED",
          "ACCEPTED",
          "PREPARING",
          "OUT_FOR_DELIVERY",
        ],
      },

      nextStatusAt: {
        lte: now,
      },
    },

    select: {
      id: true,
      status: true,
      nextStatusAt: true,
    },

    orderBy: {
      nextStatusAt: "asc",
    },

    take: 100,
  });

  let processed = 0;

  for (const order of dueOrders) {
    const transition = transitions[order.status];

    if (!transition || !order.nextStatusAt) {
      continue;
    }

    try {
      const changed = await prisma.$transaction(
        async (tx) => {
          const nextStatusAt =
            transition.nextDelayMs === null
              ? null
              : new Date(
                  order.nextStatusAt!.getTime() +
                    transition.nextDelayMs
                );

          // Only update if the order is still
          // in the expected state.
          const result = await tx.order.updateMany({
            where: {
              id: order.id,
              status: order.status,
              nextStatusAt: order.nextStatusAt,
            },

            data: {
              status: transition.nextStatus,
              nextStatusAt,

              ...(transition.nextStatus === "DELIVERED"
                ? { deliveredAt: new Date() }
                : {}),
            },
          });

          // Another worker or cancellation may
          // already have changed this order.
          if (result.count !== 1) {
            return false;
          }

          await tx.orderEvent.create({
            data: {
              orderId: order.id,
              status: transition.nextStatus,
              message: transition.message,
            },
          });

          return true;
        }
      );

      if (changed) {
        processed++;

        console.log(
          `[Simulator] ${order.id}: ` +
            `${order.status} -> ${transition.nextStatus}`
        );
      }
    } catch (error) {
      console.error(
        "[Simulator] Order transition failed:",
        order.id,
        error instanceof Error
          ? error.name
          : "UnknownError"
      );
    }
  }

  return processed;
}

// Prevent overlapping polling cycles in this process.
async function runSimulatorCycle(): Promise<void> {
  if (running) {
    return;
  }

  running = true;

  try {
    await processDueOrders();
  } catch (error) {
    console.error(
      "[Simulator] Polling failed:",
      error instanceof Error
        ? error.name
        : "UnknownError"
    );
  } finally {
    running = false;
  }
}

export function startOrderSimulator(): void {
  if (simulatorTimer) {
    return;
  }

  console.log("[Simulator] Order simulator started.");

  void runSimulatorCycle();

  simulatorTimer = setInterval(() => {
    void runSimulatorCycle();
  }, POLL_INTERVAL_MS);
}

export function stopOrderSimulator(): void {
  if (!simulatorTimer) {
    return;
  }

  clearInterval(simulatorTimer);

  simulatorTimer = undefined;

  console.log("[Simulator] Order simulator stopped.");
}