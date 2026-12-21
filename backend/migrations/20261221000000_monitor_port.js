import { migrate as logger } from "../logger.js";

const migrateName = "monitor_port";

/**
 * Migrate
 *
 * Adds custom HTTP/HTTPS listen ports to proxy hosts (monitor_port /
 * monitor_ports, defaulting to 80/443).
 *
 * NOTE: some installs (e.g. the nginx-proxy-manager-monitor-zh fork) already
 * have these columns, added by that fork's own migration. Those columns are
 * kept as-is; only missing columns are added and NULL/0 values backfilled.
 *
 * @param   {Object} knex
 * @returns {Promise}
 */
const up = async (knex) => {
	logger.info(`[${migrateName}] Migrating Up...`);

	const hasMonitorPort = await knex.schema.hasColumn("proxy_host", "monitor_port");
	const hasMonitorPorts = await knex.schema.hasColumn("proxy_host", "monitor_ports");

	if (!hasMonitorPort || !hasMonitorPorts) {
		await knex.schema.alterTable("proxy_host", (table) => {
			if (!hasMonitorPort) {
				table.integer("monitor_port").notNullable().defaultTo(80);
			}
			if (!hasMonitorPorts) {
				table.integer("monitor_ports").notNullable().defaultTo(443);
			}
		});
	}

	// Backfill rows created before the columns existed (or by a fork that
	// left them NULL/0) so templates and the API always see a real port.
	await knex("proxy_host").whereNull("monitor_port").orWhere("monitor_port", 0).update({ monitor_port: 80 });
	await knex("proxy_host").whereNull("monitor_ports").orWhere("monitor_ports", 0).update({ monitor_ports: 443 });

	logger.info(`[${migrateName}] proxy_host Table altered`);
};

/**
 * Undo Migrate
 *
 * @param   {Object} knex
 * @returns {Promise}
 */
const down = async (knex) => {
	logger.info(`[${migrateName}] Migrating Down...`);

	const hasMonitorPort = await knex.schema.hasColumn("proxy_host", "monitor_port");
	const hasMonitorPorts = await knex.schema.hasColumn("proxy_host", "monitor_ports");

	if (hasMonitorPort || hasMonitorPorts) {
		await knex.schema.alterTable("proxy_host", (table) => {
			if (hasMonitorPort) {
				table.dropColumn("monitor_port");
			}
			if (hasMonitorPorts) {
				table.dropColumn("monitor_ports");
			}
		});
	}

	logger.info(`[${migrateName}] proxy_host Table altered`);
};

export { up, down };
