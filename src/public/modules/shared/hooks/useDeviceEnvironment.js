import { useEffect, useState } from "react";
import { getDeviceEnvironment, subscribeDeviceEnvironment } from "../../../../shared/device-environment.js";

export function useDeviceEnvironment() {
  const [env, setEnv] = useState(() => getDeviceEnvironment());

  useEffect(() => {
    setEnv(getDeviceEnvironment());
    return subscribeDeviceEnvironment(setEnv);
  }, []);

  return env;
}
