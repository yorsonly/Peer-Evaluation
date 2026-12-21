export default async function handler(req, res) {
	const apiUrl = process.env.PEERTRACK_API_URL;
	const writesEnabled = process.env.PEERTRACK_BROWSER_WRITES_ENABLED === "true";

	if (!apiUrl) {
		return res.status(500).json({ error: "API URL not configured" });
	}

	if (req.method !== "GET" && !writesEnabled) {
		return res.status(403).json({ error: "Browser writes are disabled" });
	}

	try {
		const url = new URL(apiUrl);
		// Forward any query parameters (e.g., ?action=getTeams)
		Object.entries(req.query || {}).forEach(([key, value]) => {
			url.searchParams.append(key, String(value));
		});

		const response = await fetch(url.toString(), {
			method: req.method,
			headers: { "Content-Type": "application/json" },
			body:
				req.method !== "GET" && req.method !== "HEAD"
					? JSON.stringify(req.body)
					: undefined,
		});

		const data = await response.text();
		res.status(response.status).send(data);
	} catch {
		res.status(502).json({ error: "Failed to reach upstream API" });
	}
}
