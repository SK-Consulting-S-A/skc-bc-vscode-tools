export const BUSINESS_CENTRAL_MCP_URL = "https://mcp.businesscentral.dynamics.com";
export const SKC_TENANT = "skc.lu";

export interface BusinessCentralMcpConnectionProfile {
    environmentName: string;
    company: string;
    configurationName: string;
}

export function encodeBusinessCentralHeaderValue(value: string): string {
    if (/^[\x20-\x7E]*$/.test(value)) {
        return value;
    }
    return `=?base64?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

export function buildBusinessCentralRequestHeaders(
    profile: BusinessCentralMcpConnectionProfile
): Record<string, string> {
    if (!profile.environmentName.trim()) {
        throw new Error("The Business Central environment is required.");
    }
    if (!profile.company.trim()) {
        throw new Error("The Business Central company is required.");
    }
    return {
        TenantId: SKC_TENANT,
        EnvironmentName: profile.environmentName,
        Company: encodeBusinessCentralHeaderValue(profile.company),
        ConfigurationName: profile.configurationName
    };
}
