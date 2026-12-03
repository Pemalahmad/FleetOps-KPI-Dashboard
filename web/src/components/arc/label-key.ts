import { isValidElement, type ReactNode } from "react";

const childrenOf = (node: ReactNode) => (node as { props: { children?: ReactNode } } & object).props.children;

/** A key for the label content: text plus element names, so a new label or icon crossfades while prop-only updates stay in place. */
export function labelKey(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") return String(node);
  if (Array.isArray(node)) return node.map(labelKey).join("");
  if (!isValidElement(node)) return "";
  const type = node.type as string | { displayName?: string; name?: string };
  return `<${typeof type === "string" ? type : type?.displayName ?? type?.name ?? ""}>${labelKey(childrenOf(node))}`;
}

/** True when the label shows any visible text; false for an icon-only label. Read from the children, not the key. */
export function labelHasText(node: ReactNode): boolean {
  if (node == null || typeof node === "boolean") return false;
  if (typeof node === "number" || typeof node === "bigint") return true;
  if (typeof node === "string") return /\S/.test(node);
  if (Array.isArray(node)) return node.some(labelHasText);
  return isValidElement(node) && labelHasText(childrenOf(node));
}
