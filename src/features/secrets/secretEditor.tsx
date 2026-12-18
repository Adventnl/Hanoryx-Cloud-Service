import { show } from "../../components/dialogs/dialogState";
import type { Project } from "../../domain/types";
import { go } from "../../state/navigation";
import { audit } from "../../state/operations";

export function secret(p: Project, old?: Project["secrets"][number]) {
  show({
    title: old ? "Rotate secret" : "New secret",
    fields: [
      {
        label: "Name",
        value: old?.name,
        readonly: !!old,
        pattern: "[A-Z_][A-Z0-9_]*",
        placeholder: "SERVICE_KEY",
      },
      {
        label: "Value",
        type: "password",
        pattern: ".{4,}",
        hint: "Use a sample value of at least four characters.",
      },
    ],
    body: old
      ? "Update the provider credential and restart clients holding earlier copies."
      : p.name + " · No runtime access by default",
    submit: old ? "Rotate" : "Create secret",
    run: (v) => {
      if (!old && p.secrets.some((x) => x.name === v.Name))
        return "Name already in use.";
      if (!v.Value.trim()) return "Enter a value.";
      if (old) {
        old.version++;
        old.at = Date.now();
      } else
        p.secrets.unshift({
          name: v.Name,
          version: 1,
          at: Date.now(),
          targets: [],
        });
      audit(p, (old ? "Rotated " : "Created ") + v.Name);
      go("secrets", p, v.Name);
    },
  });
}
