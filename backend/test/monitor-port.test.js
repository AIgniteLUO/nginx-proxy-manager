/**
 * Custom proxy host listen ports (monitor_port / monitor_ports):
 * - _listen.conf renders them, falling back to 80/443 for hosts without
 *   the fields (redirection/dead hosts include the same template)
 * - the render-time check refuses non-integer / out-of-range stored values
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import { hostnameRecordsTaken, listenPortsForHost } from "../lib/host-listen-ports.js";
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

describe("same hostname on different listen ports", () => {
	it("derives listen ports, HTTPS only with a certificate", () => {
		assert.deepEqual(listenPortsForHost({}), [80]);
		assert.deepEqual(listenPortsForHost({ certificate_id: 1 }), [80, 443]);
		assert.deepEqual(listenPortsForHost({ monitor_port: 81, monitor_ports: 8443 }), [81]);
		assert.deepEqual(
			listenPortsForHost({ monitor_port: 81, monitor_ports: 8443, certificate_id: "new" }),
			[81, 8443],
		);
		// Redirection/dead hosts ignore monitor fields and always use 80/443
		assert.deepEqual(listenPortsForHost({ monitor_port: 81, certificate_id: 1 }, "dead"), [80, 443]);
	});

	it("only counts a hostname as taken on an overlapping port", () => {
		const www = [
			{ id: 1, domain_names: ["www.example.com"], monitor_port: 80, monitor_ports: 443, certificate_id: 1 },
		];
		// Jira-style second host: same hostname, HTTP on 81, no certificate
		assert.equal(hostnameRecordsTaken("www.example.com", www, 0, [81]), false);
		assert.equal(hostnameRecordsTaken("www.example.com", www, 0, [8443]), false);
		assert.equal(hostnameRecordsTaken("WWW.EXAMPLE.COM", www, 0, [80]), true);
		// Adding a certificate on the standard HTTPS port would clash
		assert.equal(hostnameRecordsTaken("www.example.com", www, 0, [81, 443]), true);
		// Updating the host itself is not a clash
		assert.equal(hostnameRecordsTaken("www.example.com", www, 1, [80, 443]), false);
		// Legacy callers without ports keep the any-port check
		assert.equal(hostnameRecordsTaken("www.example.com", www, 0), true);
		assert.equal(hostnameRecordsTaken("other.example.com", www, 0, [80]), false);
	});

	it("checks redirection/dead rows against their fixed 80/443 ports", () => {
		const dead = [{ id: 2, domain_names: ["www.example.com"], certificate_id: 1 }];
		assert.equal(hostnameRecordsTaken("www.example.com", dead, 0, [81], "dead"), false);
		assert.equal(hostnameRecordsTaken("www.example.com", dead, 0, [443], "dead"), true);
	});
});
