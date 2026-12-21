import packageJson from "../../package.json";

const DEFAULT_GITHUB_REPO = "John-Varghese-EH/BriefReady";

const configuredRepo =
  process.env.NEXT_PUBLIC_GITHUB_REPO?.trim().replace(/^\/+|\/+$/g, "") ||
  DEFAULT_GITHUB_REPO;

export const APP_VERSION =
  process.env.NEXT_PUBLIC_APP_VERSION?.trim() || `v${packageJson.version}`;

export const EXTENSION_VERSION =
  process.env.NEXT_PUBLIC_EXTENSION_VERSION?.trim() || `v${packageJson.version}`;

export const GITHUB_REPO_URL =
  process.env.NEXT_PUBLIC_GITHUB_REPO_URL?.trim() ||
  `https://github.com/${configuredRepo}`;

export const GITHUB_RELEASES_URL =
  process.env.NEXT_PUBLIC_GITHUB_RELEASES_URL?.trim() ||
  `${GITHUB_REPO_URL}/releases/latest`;

export const EXTENSION_ZIP_URL =
  process.env.NEXT_PUBLIC_EXTENSION_ZIP_URL?.trim() ||
  "/downloads/briefready-extension.zip";

export const EXTENSION_FIREFOX_ZIP_URL =
  process.env.NEXT_PUBLIC_EXTENSION_FIREFOX_ZIP_URL?.trim() ||
  "/downloads/briefready-extension-firefox.zip";

export const STORE_URLS = {
  // Replace fallback constants or set NEXT_PUBLIC_*_STORE_URL once store listings are published.
  edge:
    process.env.NEXT_PUBLIC_EDGE_STORE_URL?.trim() ||
    GITHUB_RELEASES_URL,
  firefox:
    process.env.NEXT_PUBLIC_FIREFOX_STORE_URL?.trim() ||
    GITHUB_RELEASES_URL,
  opera:
    process.env.NEXT_PUBLIC_OPERA_STORE_URL?.trim() ||
    GITHUB_RELEASES_URL,
} as const;

export const STORE_LISTING_LIVE = {
  edge: Boolean(process.env.NEXT_PUBLIC_EDGE_STORE_URL?.trim()),
  firefox: Boolean(process.env.NEXT_PUBLIC_FIREFOX_STORE_URL?.trim()),
  opera: Boolean(process.env.NEXT_PUBLIC_OPERA_STORE_URL?.trim()),
} as const;
