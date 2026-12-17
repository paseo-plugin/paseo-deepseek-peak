import { useEffect, useState } from "react";

/** Current time, refreshed every `intervalMs`; stops when the surface unmounts. */
export function useNow(intervalMs = 30_000): Date {
	const [now, setNow] = useState(() => new Date());
	useEffect(() => {
		const timer = setInterval(() => setNow(new Date()), intervalMs);
		return () => clearInterval(timer);
	}, [intervalMs]);
	return now;
}
