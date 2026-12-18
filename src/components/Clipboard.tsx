import { Copy } from "lucide-react";
import { notify } from "../state/workspace";
import { Button } from "./Button";

export function Clipboard({ text }: { text: string }) {
  return (
    <Button
      icon={Copy}
      title="Copy"
      aria-label={"Copy " + text}
      className="ghost"
      onClick={() =>
        navigator.clipboard
          ?.writeText(text)
          .then(() => notify("Copied"))
          .catch(() => notify("Copy unavailable. Select the text manually."))
      }
    />
  );
}
