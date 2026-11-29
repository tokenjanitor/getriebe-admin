import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, type Page } from "./api.js";

export type AuthFailure = (status: 401 | 403) => void;

export function handleAuth(error: unknown, onAuth: AuthFailure) {
  if (
    error instanceof ApiError &&
    (error.status === 401 || error.status === 403)
  ) {
    onAuth(error.status);
    return true;
  }
  return false;
}

export function useResource<T>(
  read: () => Promise<T>,
  onAuth: AuthFailure,
  interval?: number,
) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loadedRevision, setLoadedRevision] = useState(-1);
  const refresh = useCallback(() => {
    setRevision((current) => current + 1);
  }, []);

  useEffect(() => {
    let active = true;
    let reading = false;
    async function load() {
      if (reading) return;
      reading = true;
      try {
        const value = await read();
        if (!active) return;
        setData(value);
        setError(false);
      } catch (failure) {
        if (active && !handleAuth(failure, onAuth)) setError(true);
      } finally {
        reading = false;
        if (active) setLoadedRevision(revision);
      }
    }
    void load();
    const timer =
      interval === undefined
        ? undefined
        : window.setInterval(() => void load(), interval);
    return () => {
      active = false;
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [read, onAuth, revision, interval]);

  return { data, error, loading: loadedRevision !== revision, refresh };
}

export function usePages<T>(
  read: (cursor?: string) => Promise<Page<T>>,
  onAuth: AuthFailure,
  interval?: number,
) {
  const first = useCallback(() => read(), [read]);
  const resource = useResource(first, onAuth, interval);
  const [additional, setAdditional] = useState<{
    first: Page<T>;
    page: Page<T>;
  }>();
  const [pending, setPending] = useState(false);
  const [pageError, setPageError] = useState(false);
  const active = useRef(false);
  const latestFirst = useRef<Page<T> | undefined>(undefined);
  const extra =
    additional?.first === resource.data ? additional?.page : undefined;
  const firstPage = resource.data;
  const nextCursor = extra ? extra.nextCursor : firstPage?.nextCursor;

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  useEffect(() => {
    latestFirst.current = firstPage;
    setPageError(false);
  }, [firstPage]);

  async function more() {
    if (pending || nextCursor === undefined || firstPage === undefined) return;
    setPending(true);
    setPageError(false);
    try {
      const page = await read(nextCursor);
      if (active.current && latestFirst.current === firstPage) {
        setAdditional({
          first: firstPage,
          page: { ...page, items: [...(extra?.items ?? []), ...page.items] },
        });
      }
    } catch (error) {
      if (active.current && !handleAuth(error, onAuth)) setPageError(true);
    } finally {
      if (active.current) setPending(false);
    }
  }

  return {
    ...resource,
    items: firstPage
      ? [...firstPage.items, ...(extra?.items ?? [])]
      : undefined,
    pending,
    pageError,
    more: nextCursor === undefined ? undefined : more,
  };
}
