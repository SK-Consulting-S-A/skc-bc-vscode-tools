import * as vscode from "vscode";
import {
    BUSINESS_CENTRAL_MCP_URL,
    SKC_TENANT,
    buildBusinessCentralRequestHeaders,
    type BusinessCentralMcpConnectionProfile
} from "./businessCentralMcpConnection";

let connectionProfile: BusinessCentralMcpConnectionProfile | undefined;

async function promptForConnectionProfile(): Promise<BusinessCentralMcpConnectionProfile> {
    const environmentName = await vscode.window.showInputBox({
        title: "Business Central environment",
        prompt: "Enter the Business Central environment for skc.lu.",
        value: connectionProfile?.environmentName ?? "Production",
        placeHolder: "Production",
        ignoreFocusOut: true
    });
    if (environmentName === undefined) {
        throw new Error("Business Central MCP connection was cancelled.");
    }
    if (!environmentName.trim()) {
        throw new Error("The Business Central environment is required.");
    }

    const company = await vscode.window.showInputBox({
        title: "Business Central company",
        prompt: "Enter the Business Central company name for skc.lu.",
        value: connectionProfile?.company ?? "",
        placeHolder: "Company name exactly as shown in Business Central",
        ignoreFocusOut: true
    });
    if (company === undefined) {
        throw new Error("Business Central MCP connection was cancelled.");
    }
    if (!company.trim()) {
        throw new Error("The Business Central company is required.");
    }

    const configurationName = await vscode.window.showInputBox({
        title: "Business Central MCP configuration",
        prompt: "Optional. Enter the Business Central MCP configuration name, or leave blank for the default read-only configuration.",
        value: connectionProfile?.configurationName ?? "",
        placeHolder: "SKC - AL Object ID Reservation",
        ignoreFocusOut: true
    });
    if (configurationName === undefined) {
        throw new Error("Business Central MCP connection was cancelled.");
    }

    connectionProfile = {
        environmentName: environmentName.trim(),
        company: company.trim(),
        configurationName: configurationName.trim()
    };
    return connectionProfile;
}

function createServerDefinition(): vscode.McpHttpServerDefinition {
    return new vscode.McpHttpServerDefinition(
        "SKC Business Central MCP (skc.lu)",
        vscode.Uri.parse(BUSINESS_CENTRAL_MCP_URL)
    );
}

export function registerBusinessCentralMcpProvider(
    context: vscode.ExtensionContext,
    channel: vscode.OutputChannel
): boolean {
    const languageModelApi = (vscode as unknown as {
        lm?: {
            registerMcpServerDefinitionProvider?: (
                id: string,
                provider: vscode.McpServerDefinitionProvider<vscode.McpHttpServerDefinition>
            ) => vscode.Disposable;
        };
    }).lm;

    if (!languageModelApi?.registerMcpServerDefinitionProvider) {
        channel.appendLine(
            "[SKC] This VS Code version does not support extension-provided MCP server definitions; the Business Central preset remains available."
        );
        return false;
    }

    const provider: vscode.McpServerDefinitionProvider<vscode.McpHttpServerDefinition> = {
        provideMcpServerDefinitions: () => [createServerDefinition()],
        async resolveMcpServerDefinition(server) {
            const profile = await promptForConnectionProfile();
            server.headers = buildBusinessCentralRequestHeaders(profile);
            server.version = `${SKC_TENANT}:${profile.environmentName}:${profile.company}:${profile.configurationName || "default"}`;
            channel.appendLine(
                `[SKC] Resolved Business Central MCP for tenant ${SKC_TENANT}, environment ${profile.environmentName}. VS Code will handle Microsoft sign-in.`
            );
            return server;
        }
    };

    const registration = languageModelApi.registerMcpServerDefinitionProvider(
        "skc.business-central-mcp",
        provider
    );
    context.subscriptions.push(registration);
    channel.appendLine("[SKC] Registered MCP provider: SKC Business Central MCP (skc.lu)");
    return true;
}
