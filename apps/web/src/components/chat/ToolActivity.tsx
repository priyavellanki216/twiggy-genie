import {
  CheckCircle2,
  CircleAlert,
  LoaderCircle,
  Wrench,
} from "lucide-react";

import type {
  ToolExecution,
  ToolName,
} from "../../types/chat";

interface ToolActivityProps {
  activities: ToolExecution[];
}

const TOOL_LABELS: Record<ToolName, string> = {
  search_restaurants: "Search restaurants",

  get_menu: "Check eligible menu",

  add_to_cart: "Update cart",

  view_cart: "Check cart",

  preview_order: "Prepare checkout preview",

  place_order: "Process order approval",

  track_order: "Check order status",

  cancel_order: "Process cancellation",
};

export default function ToolActivity({
  activities,
}: ToolActivityProps) {
  if (activities.length === 0) {
    return null;
  }

  return (
    <div
      className="tool-activity"
      aria-live="polite"
    >
      <div className="tool-activity-heading">
        <Wrench size={14} />

        <span>Genie activity</span>
      </div>

      {activities.map((activity, index) => (
        <div
          key={`${activity.toolName}-${index}`}
          className={
            `tool-activity-row ` +
            `tool-${activity.state.toLowerCase()}`
          }
        >
          {activity.state === "RUNNING" && (
            <LoaderCircle
              size={16}
              className="spinner"
            />
          )}

          {activity.state === "COMPLETED" && (
            <CheckCircle2 size={16} />
          )}

          {activity.state === "FAILED" && (
            <CircleAlert size={16} />
          )}

          <div className="tool-activity-label">
            <span>
              {TOOL_LABELS[activity.toolName]}
            </span>

            <code>{activity.toolName}</code>
          </div>

          <span className="tool-latency">
            {activity.state === "RUNNING"
              ? "Running…"
              : activity.latencyMs !== undefined
                ? `${activity.latencyMs} ms`
                : activity.state === "FAILED"
                  ? "Failed"
                  : "Done"}
          </span>
        </div>
      ))}
    </div>
  );
}