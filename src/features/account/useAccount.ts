import { useCallback, useEffect, useRef, useState } from "react";
import {
  accountStatus,
  asError,
  listenAccount,
  nativeAvailable,
} from "../../platform/pixiv";
import type { Account, AccountStatus } from "../../platform/pixiv";

// `onSwitch` runs before every successful account change so sessions never mix accounts.
export function useAccount(onSwitch: () => void) {
  const [account, setAccount] = useState<Account | null>(null);
  const [error, setError] = useState("");
  const switched = useRef(onSwitch);
  useEffect(() => {
    switched.current = onSwitch;
  });
  const update = useCallback((status: AccountStatus) => {
    setError(status.error ?? "");
    if (!status.error) {
      switched.current();
      setAccount(status.account);
    }
  }, []);
  useEffect(() => {
    if (!nativeAvailable) return;
    let alive = true;
    let unlisten: (() => void) | undefined;
    let receivedEvent = false;
    listenAccount((status) => {
      receivedEvent = true;
      if (alive) update(status);
    })
      .then((stop) => {
        if (alive) unlisten = stop;
        else stop();
      })
      .catch((reason) => {
        if (alive) setError(asError(reason).message);
      });
    accountStatus()
      .then((status) => {
        if (alive && !receivedEvent) update(status);
      })
      .catch((reason) => {
        if (alive && !receivedEvent) setError(asError(reason).message);
      });
    return () => {
      alive = false;
      unlisten?.();
    };
  }, [update]);
  return { account, error, update };
}
