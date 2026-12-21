import type { ReactNode as Node } from "react";
import { render } from "../../state/workspace";

export type Field = {
  label: string;
  value?: string;
  options?: string[];
  type?: string;
  optional?: boolean;
  placeholder?: string;
  min?: number;
  max?: number;
  pattern?: string;
  hint?: string;
  readonly?: boolean;
};

export type Values = Record<string, string>;

export type Modal = {
  title: string;
  body?: Node | ((v: Values) => Node);
  fields?: Field[];
  submit?: string;
  danger?: boolean;
  run?: (v: Values) => string | void | Promise<string | void>;
  wide?: boolean;
};

let current: { key: number; modal: Modal } | undefined;
let nextKey = 0;

export function getDialog() {
  return current;
}

export function close() {
  current = undefined;
  render();
}

export function show(m: Modal) {
  if (current?.modal !== m) current = { key: ++nextKey, modal: m };
  render();
}

export function confirmAction(
  title: string,
  body: Node,
  run: () => void | string,
  submit = "Confirm",
  danger = true,
) {
  show({ title, body, run, submit, danger });
}
