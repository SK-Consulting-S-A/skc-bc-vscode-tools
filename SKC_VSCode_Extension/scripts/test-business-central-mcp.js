#!/usr/bin/env node
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const esbuild = require("esbuild");

const outputPath = path.join(os.tmpdir(), `skc-bc-mcp-connection-${process.pid}.cjs`);

try {
    esbuild.buildSync({
        entryPoints: [path.join(__dirname, "..", "src", "businessCentralMcpConnection.ts")],
        bundle: true,
        platform: "node",
        format: "cjs",
        outfile: outputPath,
        logLevel: "silent"
    });

    const {
        SKC_TENANT,
        buildBusinessCentralRequestHeaders,
        encodeBusinessCentralHeaderValue
    } = require(outputPath);

    assert.equal(SKC_TENANT, "skc.lu");
    assert.equal(encodeBusinessCentralHeaderValue("SK"), "SK");
    assert.equal(encodeBusinessCentralHeaderValue("SK Consulting S.à"), "=?base64?U0sgQ29uc3VsdGluZyBTLsOg?=");

    const headers = buildBusinessCentralRequestHeaders({
        environmentName: "Production",
        company: "SK Consulting S.à",
        configurationName: "SKC - AL Object ID Reservation"
    });

    assert.equal("Authorization" in headers, false);
    assert.equal(headers.TenantId, "skc.lu");
    assert.equal(headers.EnvironmentName, "Production");
    assert.equal(headers.Company, "=?base64?U0sgQ29uc3VsdGluZyBTLsOg?=");
    assert.equal(headers.ConfigurationName, "SKC - AL Object ID Reservation");
    assert.equal("password" in headers, false);
    assert.throws(
        () => buildBusinessCentralRequestHeaders({ environmentName: "", company: "SK", configurationName: "" }),
        /environment is required/
    );

    console.log("Business Central MCP connection tests passed.");
} finally {
    fs.rmSync(outputPath, { force: true });
}
