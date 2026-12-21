import { LoaderCircle } from "lucide-react";

export function Status({ value }: { value: string }) {
  const tone = [
    "Active",
    "Running",
    "Listening",
    "Healthy",
    "Ready",
    "Completed",
    "Online",
    "Verified",
    "Enabled",
    "Connected",
  ].includes(value)
    ? "green"
    : ["Failed", "Revoked", "Banned", "Error"].includes(value)
      ? "red"
      : [
            "Unknown",
            "Degraded",
            "Interrupted",
            "Awaiting approval",
            "Partially applied",
            "Needs attention",
            "Setup required",
          ].includes(value)
        ? "amber"
        : "";
  return (
    <span className={"status " + tone}>
      {[
        "Building",
        "Provisioning",
        "Deleting",
        "Canceling",
        "Applying",
      ].includes(value) ? (
        <LoaderCircle className="spin" size={14} />
      ) : (
        <i />
      )}
      {value}
    </span>
  );
}
