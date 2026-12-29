import { randomBytes } from "node:crypto";

export interface FencedPromptResult {
  tagName: string;
  fencedText: string;
}

export function generateFenceTagName(): string {
  const nonce = randomBytes(6).toString("hex");
  return `client_msg_${nonce}`;
}

export function fenceUntrustedInput(
  rawText: string,
  tagNameOverride?: string
): FencedPromptResult {
  const tagName =
    tagNameOverride && /^[a-z][a-z0-9_]{3,48}$/i.test(tagNameOverride)
      ? tagNameOverride
      : generateFenceTagName();

  const escapedTag = new RegExp(`</?\\s*${tagName}\\s*>`, "gi");
  const sanitized = rawText
    .replace(escapedTag, "[untrusted_tag]")
    .replace(/<\/?\s*client_msg_[a-f0-9]+\s*>/gi, "[untrusted_tag]")
    .replace(/<\/?\s*untrusted_client_message(?:_[a-z0-9]+)?\s*>/gi, "[untrusted_tag]");

  return {
    tagName,
    fencedText: `<${tagName}>\n${sanitized}\n</${tagName}>`,
  };
}
