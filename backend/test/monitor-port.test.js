/**
 * Custom proxy host listen ports (monitor_port / monitor_ports):
 * - _listen.conf renders them, falling back to 80/443 for hosts without
 *   the fields (redirection/dead hosts include the same template)
 * - the render-time check refuses non-integer / out-of-range stored values
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import { assertHostRenderable } from "../lib/nginx-values.js";
import utils from "../lib/utils.js";

const renderListen = async (ctx) => {
	const template = fs.readFileSync(new URL("../templates/_listen.conf", import.meta.url), "utf8");
	return utils.getRenderEngine().parseAndRender(template, {
		domain_names: ["example.com"],
		ipv6: true,
		certificate: { provider: "letsencrypt" },
		http2_support: true,
		...ctx,
	});
};

describe("monitor listen ports", () => {
	it("renders custom ports", async () => {
		const out = await renderListen({ monitor_port: 8080, monitor_ports: 8443 });
		assert.match(out, /listen 8080;/);
		assert.match(out, /listen \[::\]:8080;/);
		assert.match(out, /listen 8443 ssl;/);
		assert.match(out, /listen \[::\]:8443 ssl;/);
	});

	it("falls back to 80/443 when fields are absent", async () => {
		const out = await renderListen({});
		assert.match(out, /listen 80;/);
		assert.match(out, /listen 443 ssl;/);
	});

	it("render-time check accepts valid ports and refuses bad ones", () => {
		const host = (o) => ({ id: 1, domain_names: ["example.com"], forward_host: "backend", locations: [], ...o });
		assertHostRenderable("proxy_host", host({ monitor_port: 8080, monitor_ports: 8443 }));
		assertHostRenderable("proxy_host", host({}));
		for (const bad of [0, 65536, -1, 80.5, "80; return 200", "abc"]) {
			assert.throws(
				() => assertHostRenderable("proxy_host", host({ monitor_port: bad })),
				(err) => err.unsafeNginxValue === true,
				`monitor_port ${JSON.stringify(bad)} should be refused`,
			);
		}
	});
});
