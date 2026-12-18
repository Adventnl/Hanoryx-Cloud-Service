import { ChevronLeft } from "lucide-react";
import type { ReactNode as Node } from "react";
import { Filaments } from "../animations/Filaments";
import { Button } from "./Button";
import { Gauge } from "./page-head/Gauge";

export function Head({
  title,
  children,
  back,
}: {
  title: string;
  children?: Node;
  back?: () => void;
}) {
  return (
    <div className="head">
      <div className="inline">
        {back && <Button icon={ChevronLeft} aria-label="Back" onClick={back} />}
        <h1>{title}</h1>
        <Gauge />
      </div>
      <Filaments />
      <div className="actions">{children}</div>
    </div>
  );
}
