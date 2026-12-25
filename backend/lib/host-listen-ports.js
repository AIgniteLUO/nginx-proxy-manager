/**
 * Which ports a host's nginx server block listens on.
 *
 * Proxy hosts may use custom listen ports (monitor_port / monitor_ports);
 * redirection and dead hosts always use 80/443. The HTTPS port is only
 * listened on when a certificate is attached (certificate_id may be the
 * string "new" for a certificate about to be requested).
 *
 * @param   {Object}  host   host row or candidate data
 * @param   {String}  [type] 'proxy', 'redirection' or 'dead'
 * @returns {Array}   listen ports, HTTP first
 */
export const listenPortsForHost = (host, type = "proxy") => {
	const httpPort = type === "proxy" ? host.monitor_port || 80 : 80;
	const httpsPort = type === "proxy" ? host.monitor_ports || 443 : 443;
	return host.certificate_id ? [Number(httpPort), Number(httpsPort)] : [Number(httpPort)];
};

/**
 * Does an existing host record already serve this hostname on one of the
 * candidate listen ports? The same hostname on different ports is fine in
 * nginx (e.g. www.example.com on 80 and on 81), so only an overlapping
 * port counts as taken. Without listenPorts, any match counts (legacy
 * behaviour for callers that always listen on 80/443).
 *
 * @param   {String}  hostname
 * @param   {Array}   existingRows
 * @param   {Integer} [ignoreId]    record being updated, if any
 * @param   {Array}   [listenPorts] candidate listen ports
 * @param   {String}  [rowType]     type of the existing rows
 * @returns {Boolean}
 */
export const hostnameRecordsTaken = (hostname, existingRows, ignoreId, listenPorts, rowType = "proxy") => {
	if (!existingRows?.length) {
		return false;
	}
	return existingRows.some((existingRow) => {
		if (ignoreId && ignoreId === existingRow.id) {
			return false;
		}
		const domainMatches = existingRow.domain_names?.some(
			(existingHostname) => existingHostname.toLowerCase() === hostname.toLowerCase(),
		);
		if (!domainMatches) {
			return false;
		}
		if (!listenPorts?.length) {
			return true;
		}
		return listenPortsForHost(existingRow, rowType).some((port) => listenPorts.includes(port));
	});
};
