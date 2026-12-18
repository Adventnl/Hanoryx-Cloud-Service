import { useSyncExternalStore } from "react";
import { getRevision, subscribe } from "../state/workspace";

export const useCloud = () => useSyncExternalStore(subscribe, getRevision);
