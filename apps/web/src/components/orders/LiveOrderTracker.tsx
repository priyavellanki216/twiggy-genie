import {
  useEffect,
  useState,
} from "react";

import {
  CheckCircle2,
  ChefHat,
  Clock3,
  Bike,
  PackageCheck,
  XCircle,
} from "lucide-react";

import {
  API_BASE_URL,
} from "../../api/client";

interface LiveOrderTrackerProps {
  orderId: string;

  token: string;
}

const stages = [
  {
    status: "PLACED",
    label: "Order placed",
    icon: Clock3,
  },
  {
    status: "ACCEPTED",
    label: "Restaurant accepted",
    icon: CheckCircle2,
  },
  {
    status: "PREPARING",
    label: "Preparing your food",
    icon: ChefHat,
  },
  {
    status: "OUT_FOR_DELIVERY",
    label: "Out for delivery",
    icon: Bike,
  },
  {
    status: "DELIVERED",
    label: "Delivered",
    icon: PackageCheck,
  },
];

export default function LiveOrderTracker({
  orderId,
  token,
}: LiveOrderTrackerProps) {
  const [status, setStatus] =
    useState("");

  const [connection, setConnection] =
    useState("Connecting…");

  useEffect(() => {
    const controller =
      new AbortController();

    const { signal } = controller;

    let reconnectTimer:
      | ReturnType<typeof setTimeout>
      | undefined;

    let reconnectDelay = 2000;

    async function connect(): Promise<void> {
      try {
        const response = await fetch(
          `${API_BASE_URL}/orders/` +
            `${encodeURIComponent(orderId)}/events`,
          {
            method: "GET",

            headers: {
              Authorization:
                `Bearer ${token}`,

              Accept:
                "text/event-stream",
            },

            cache: "no-store",

            redirect: "error",

            signal,
          }
        );

        if (signal.aborted) {
          return;
        }

        if (
          [400, 401, 403, 404].includes(
            response.status
          )
        ) {
          setConnection(
            "Tracking unavailable. Check your session or order history."
          );

          return;
        }

        if (
          !response.ok ||
          !response.body ||
          !response.headers
            .get("content-type")
            ?.includes("text/event-stream")
        ) {
          throw new Error(
            "Tracking stream unavailable."
          );
        }

        const reader = response.body
          .pipeThrough(
            new TextDecoderStream()
          )
          .getReader();

        let buffer = "";

        while (!signal.aborted) {
          const { value, done } =
            await reader.read();

          if (signal.aborted) {
            return;
          }

          if (done) {
            break;
          }

          buffer += value;

          const blocks = buffer
            .replace(/\r\n/g, "\n")
            .split("\n\n");

          buffer = blocks.pop() ?? "";

          for (const block of blocks) {
            if (
              block.startsWith("event: stop")
            ) {
              setConnection(
                "Live tracking ended."
              );

              return;
            }

            if (
              !block.startsWith("data: ")
            ) {
              continue;
            }

            const event = JSON.parse(
              block.slice(6)
            ) as {
              id?: string;
              status?: string;
            };

            if (
              event.id !== orderId ||
              !event.status
            ) {
              continue;
            }

            const recognised =
              stages.some(
                (stage) =>
                  stage.status === event.status
              ) ||
              event.status === "CANCELLED";

            if (!recognised) {
              continue;
            }

            setStatus(event.status);

            reconnectDelay = 2000;

            if (
              event.status === "DELIVERED" ||
              event.status === "CANCELLED"
            ) {
              setConnection(
                "Tracking complete"
              );

              return;
            }

            setConnection("Live updates");
          }
        }
      } catch {
        if (signal.aborted) {
          return;
        }
      }

      if (!signal.aborted) {
        setConnection("Reconnecting…");

        reconnectTimer = setTimeout(
          () => {
            void connect();
          },
          reconnectDelay
        );

        reconnectDelay = Math.min(
          reconnectDelay * 2,
          30000
        );
      }
    }

    void connect();

    return () => {
      controller.abort();

      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
      }
    };
  }, [orderId, token]);

  const currentIndex = stages.findIndex(
    (stage) => stage.status === status
  );

  return (
    <section
      className="live-order-tracker"
      aria-label="Live order tracking"
    >
      <div className="live-order-heading">
        <strong>Order tracking</strong>

        <span>{connection}</span>
      </div>

      <p className="live-order-reference">
        Order #{orderId.slice(0, 8)}
      </p>

      <div aria-live="polite">
        {status === "CANCELLED" ? (
          <div className="live-order-cancelled">
            <XCircle size={20} />

            <span>Order cancelled</span>
          </div>
        ) : (
          stages.map((stage, index) => {
            const Icon = stage.icon;

            const completed =
              index < currentIndex ||
              (
                status === "DELIVERED" &&
                index === currentIndex
              );

            const active =
              index === currentIndex &&
              !completed;

            return (
              <div
                key={stage.status}
                className={
                  "live-order-stage" +
                  (completed
                    ? " completed"
                    : active
                      ? " active"
                      : "")
                }
                aria-current={
                  active ? "step" : undefined
                }
              >
                <div className="live-stage-icon">
                  {completed ? (
                    <CheckCircle2 size={18} />
                  ) : (
                    <Icon size={18} />
                  )}
                </div>

                <span>{stage.label}</span>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}