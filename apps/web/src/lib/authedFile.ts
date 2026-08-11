"use client";

/**
 * Reading files that need a login.
 *
 * Uploaded documents are no longer public — they come from
 * `GET /api/v1/files/:key`, which checks that the caller owns the file (or is an
 * admin). That check reads the `Authorization` header, and a browser does not
 * send headers for `<img src>` or a plain link: the token lives in localStorage,
 * not in a cookie, so the request would arrive anonymous and get a 401.
 *
 * So the file is fetched through the same axios instance every other call uses —
 * which attaches the token — and turned into an object URL the browser can
 * render. The URL is scoped to this tab and dies with it, so unlike the old
 * `/uploads/...` links there is nothing to leak.
 */

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

/**
 * `/uploads/<key>` → `/files/<key>`, the path the API serves it from.
 *
 * Keys carry folders (`sellers/<id>/badges/<uuid>.png`), so slashes are part of
 * the key. `..` is refused rather than passed on — the API checks too, but a
 * traversal attempt should not be worth a round trip.
 */
function apiPathFor(storedPath: string): string | null {
  const m = storedPath.match(/^\/uploads\/([A-Za-z0-9._\-/]+)$/);
  if (!m || m[1].split("/").includes("..")) return null;
  return `/files/${m[1]}`;
}

async function fetchObjectUrl(storedPath: string): Promise<string> {
  // Anything already absolute is somebody else's URL — a courier's label PDF,
  // say — and is used as-is rather than looked for in our storage.
  if (/^(https?:|blob:|data:)/i.test(storedPath)) return storedPath;

  const apiPath = apiPathFor(storedPath);
  if (!apiPath) return "";

  const { data } = await api.get(apiPath, { responseType: "blob" });
  return URL.createObjectURL(data as Blob);
}

/**
 * An object URL for a stored path, fetched with the caller's token.
 *
 * Returns "" while loading, when there is nothing to show, or when the file is
 * gone or forbidden — callers render their empty state for all of those, since
 * none of them is worth a broken image icon.
 */
export function useAuthedFile(storedPath: string | null | undefined): string {
  const [url, setUrl] = useState("");

  useEffect(() => {
    if (!storedPath) {
      setUrl("");
      return;
    }
    // A local preview of a file the user just picked is already displayable.
    if (/^(blob:|data:)/i.test(storedPath)) {
      setUrl(storedPath);
      return;
    }

    let cancelled = false;
    let created = "";

    fetchObjectUrl(storedPath)
      .then((next) => {
        if (cancelled) {
          // Resolved after unmount — release it rather than leak the blob.
          if (next.startsWith("blob:")) URL.revokeObjectURL(next);
          return;
        }
        created = next;
        setUrl(next);
      })
      .catch(() => {
        if (!cancelled) setUrl("");
      });

    return () => {
      cancelled = true;
      if (created.startsWith("blob:")) URL.revokeObjectURL(created);
    };
  }, [storedPath]);

  return url;
}

/**
 * Opens a stored file in a new tab.
 *
 * The object URL is revoked on a delay rather than immediately — revoking it in
 * the same tick can beat the new tab to reading it, and the tab lands on a blank
 * page. A minute is far longer than the browser needs and still bounded.
 */
export async function openAuthedFile(storedPath: string): Promise<void> {
  const url = await fetchObjectUrl(storedPath);
  if (!url) return;
  window.open(url, "_blank", "noopener,noreferrer");
  if (url.startsWith("blob:")) {
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}
