import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { spawn } from "child_process";
import {
  authentication,
  commands,
  ConfigurationTarget,
  env,
  ExtensionContext,
  OutputChannel,
  extensions,
  window,
  workspace,
  Uri,
  Range,
  Selection,
  TextEditorRevealType,
  lm,
  LanguageModelTextPart,
  CancellationTokenSource
} from "vscode";
import type { SourceFileItem, TargetLanguageItem } from "./translationsView";
import { registerBusinessCentralMcpProvider } from "./businessCentralMcpProvider";
// Heavy modules (translationsView, translationService, translationTools) are loaded lazily in setImmediate
// so activation returns quickly and "Activating..." does not hang.

const OUTPUT_CHANNEL_NAME = "SKC Workstation Tools";
const STATE_KEY = "skc.presetsApplied";
const STATE_VERSION_KEY = "skc.presetsVersion";
const STATE_NEWS_SHOWN_KEY = "skc.newsShownForVersion";
const STATE_LAST_EXTENSION_IDS_KEY = "skc.lastAppliedExtensionIds";
let nativeBusinessCentralMcpProviderAvailable = false;

export async function activate(context: ExtensionContext): Promise<void> {
  const channel = window.createOutputChannel(OUTPUT_CHANNEL_NAME);
  context.subscriptions.push(channel);
  nativeBusinessCentralMcpProviderAvailable =
    registerBusinessCentralMcpProvider(context, channel);

  const currentVersion = (context.extension?.packageJSON?.version as string | undefined) ?? "unknown";
  channel.appendLine("=".repeat(60));
  channel.appendLine(`SKC Workstation Tools v${currentVersion} - Business Central, Power Platform and Azure toolkit`);
  channel.appendLine("=".repeat(60));
  channel.appendLine(`[SKC] Extension activated in ${env.appName}`);
  channel.appendLine(`[SKC] Workspace: ${workspace.workspaceFolders?.[0]?.uri.fsPath ?? "No workspace"}`);
  channel.appendLine("");

  const forkCopilotChatCommand = commands.registerCommand("skc.forkCopilotChat", async () => {
    const availableCommands = await commands.getCommands(true);
    const nativeForkCommand = "workbench.action.chat.forkConversation";
    if (!availableCommands.includes(nativeForkCommand)) {
      void window.showWarningMessage(
        "This VS Code version does not provide native Copilot Chat forking. Update VS Code and try again."
      );
      return;
    }

    await commands.executeCommand(nativeForkCommand);
  });
  context.subscriptions.push(forkCopilotChatCommand);

  const storedVersion = context.globalState.get<string>(STATE_VERSION_KEY);
  const isNewVersion = Boolean(currentVersion && storedVersion !== currentVersion);

  const applyCommand = commands.registerCommand("skc.applyPresets", async () => {
    await applyPresets(context, channel, false);
  });
  context.subscriptions.push(applyCommand);

  const installSkillsCommand = commands.registerCommand("skc.installSkills", async () => {
    await installSkills(context, channel);
    void window.showInformationMessage("SKC skills installed.");
  });
  context.subscriptions.push(installSkillsCommand);

  const installAgentsCommand = commands.registerCommand("skc.installAgents", async () => {
    await installAgents(context, channel);
    await installInstructions(context, channel);
    void window.showInformationMessage("SKC agents installed.");
  });
  context.subscriptions.push(installAgentsCommand);

  context.subscriptions.push(commands.registerCommand("skc.configureCopilotCli", async () => {
    try {
      const { getCopilotCliHome, writeCopilotCliMcpFile } = await import("./copilotCli");
      const copilotHome = getCopilotCliHome();
      const mcpPath = workspace.getConfiguration("skc").get<string>("mcpFilePath", "").trim();
      const { servers } = await readMcpFile(mcpPath, context, channel);
      if (!servers) {
        throw new Error("No valid MCP preset found. Check skc.mcpFilePath.");
      }
      const overlay = await readPrivateMcpOverlay(channel);
      const ids = new Set(servers.map(server => isRecord(server) ? server.id : undefined));
      const merged = [...servers, ...overlay.servers.filter(server => isRecord(server) && !ids.has(server.id))];
      await writeCopilotCliMcpFile(copilotHome, merged.filter(server => !hasUnusableUrl(server) && !usesRetiredPackage(server)), message => channel.appendLine(message));
      await installSkills(context, channel, path.join(copilotHome, "skills"));
      await installAgents(context, channel, path.join(copilotHome, "agents"));
      await installInstructions(context, channel, path.join(copilotHome, "instructions"));
      void window.showInformationMessage("SKC tools configured for GitHub Copilot CLI. Restart CLI sessions and use /mcp to check servers. Set environment variables for MCP inputs before starting copilot.");
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      channel.appendLine(`[SKC] Copilot CLI setup failed: ${message}`);
      void window.showErrorMessage(`SKC Copilot CLI setup failed: ${message}`);
    }
  }));

  let cliBridge: Awaited<ReturnType<typeof import("./copilotCliBridge").startCopilotCliBridge>> | undefined;
  let bridgeHome: string | undefined;
  let bridgeStarting = false;
  let extensionDisposed = false;
  context.subscriptions.push({ dispose: () => { extensionDisposed = true; void cliBridge?.dispose(); } });
  context.subscriptions.push(commands.registerCommand("skc.startCopilotCliBridge", async () => {
    if (cliBridge || bridgeStarting) return;
    if (!workspace.isTrusted || !lm?.invokeTool) {
      void window.showWarningMessage("The CLI tool bridge requires a trusted workspace and the VS Code language-model tools API.");
      return;
    }
    bridgeStarting = true;
    try {
      const [{ startCopilotCliBridge }, { getCopilotCliHome, updateCopilotCliBridgeConfig }] = await Promise.all([
        import("./copilotCliBridge"), import("./copilotCli")
      ]);
      const allowed = new Set<string>();
      for (const extension of [context.extension, extensions.getExtension("SKConsultingSA.skc-al-workspace")]) {
        for (const tool of extension?.packageJSON?.contributes?.languageModelTools ?? []) {
          if (typeof tool.name === "string") allowed.add(tool.name);
        }
      }
      cliBridge = await startCopilotCliBridge({
        listTools: () => workspace.isTrusted ? lm.tools.filter(tool => allowed.has(tool.name)).map(tool => ({
          name: tool.name, description: tool.description, inputSchema: { ...tool.inputSchema, type: "object" }
        })) : [],
        invokeTool: async (name, input, signal) => {
          if (!workspace.isTrusted || signal.aborted) throw new Error("Workspace is untrusted or invocation was cancelled.");
          const confirmation = await window.showWarningMessage(
            `Allow Copilot CLI to run "${name}" with these inputs?\n\n${JSON.stringify(input, null, 2)}`,
            { modal: true },
            "Allow"
          );
          if (confirmation !== "Allow" || !workspace.isTrusted || signal.aborted) {
            throw new Error("Tool invocation was not confirmed or was cancelled.");
          }
          const cancellation = new CancellationTokenSource();
          const cancel = () => cancellation.cancel();
          signal.addEventListener("abort", cancel, { once: true });
          try {
            const result = await lm.invokeTool(name, { input, toolInvocationToken: undefined }, cancellation.token);
            return result.content.map(part => part instanceof LanguageModelTextPart ? part.value : "[Non-text tool result omitted]");
          } finally {
            signal.removeEventListener("abort", cancel);
            cancellation.dispose();
          }
        }
      });
      if (extensionDisposed) {
        await cliBridge.dispose();
        cliBridge = undefined;
        return;
      }
      bridgeHome = getCopilotCliHome();
      await updateCopilotCliBridgeConfig(bridgeHome, cliBridge.url, cliBridge.token);
      channel.appendLine(`[SKC] Authenticated Copilot CLI tool bridge started at ${cliBridge.url}.`);
      void window.showInformationMessage("SKC VS Code tools enabled for CLI. Keep this workspace open; restart copilot and check /mcp.");
    } catch {
      await cliBridge?.dispose();
      cliBridge = undefined;
      void window.showErrorMessage("Could not start the CLI tool bridge. Check that your CLI MCP configuration is valid and writable.");
    } finally {
      bridgeStarting = false;
    }
  }));
  context.subscriptions.push(commands.registerCommand("skc.stopCopilotCliBridge", async () => {
    if (!cliBridge || !bridgeHome || bridgeStarting) return;
    const bridge = cliBridge;
    const home = bridgeHome;
    cliBridge = undefined;
    await bridge.dispose();
    try {
      const { updateCopilotCliBridgeConfig } = await import("./copilotCli");
      await updateCopilotCliBridgeConfig(home, bridge.url);
    } catch {
      channel.appendLine("[SKC] Bridge stopped, but its CLI configuration entry could not be removed.");
    }
    void window.showInformationMessage("SKC Copilot CLI tool bridge stopped.");
  }));

  const updateBcQualityCommand = commands.registerCommand("skc.updateBcQuality", async () => {
    const choice = await window.showQuickPick([
      { label: "Update from official BCQuality main", description: "Download and validate the latest upstream plugin snapshot.", value: "live" },
      { label: "Refresh from bundled snapshot", description: "Use the snapshot shipped with this extension without network access.", value: "bundled" }
    ], { placeHolder: "Choose how to update BCQuality" });
    if (!choice) return;

    const result = await updateBcQuality(context, channel, choice.value === "live", false);
    if (result.success) {
      void window.showInformationMessage(
        result.fallback
          ? "BCQuality update could not reach upstream; the last valid offline snapshot was kept."
          : "BCQuality snapshot updated and validated."
      );
    } else {
      void window.showErrorMessage(`BCQuality update failed: ${result.message}`);
    }
  });
  context.subscriptions.push(updateBcQualityCommand);

  // Left behind by the removed "Configure MCP Auth" command; nothing reads it.
  void context.secrets.delete("skc.githubToken");

  // Defer view and startup tasks so activate() returns immediately (avoids long "Activating...").
  setImmediate(() => {
    void (async () => {
      const [
        { TranslationsProvider, TranslationJobsProvider, SourceFileItem: SourceFileItemClass, TargetLanguageItem: TargetLanguageItemClass, TranslationJobItem },
        { translateFile, createTranslationFile, configureTranslationState, cancelTrackedJob },
        { registerTranslationTools }
      ] = await Promise.all([
        import("./translationsView"),
        import("./translationService"),
        import("./translationTools")
      ]);

      await configureTranslationState(context.workspaceState);

      const translationsProvider = new TranslationsProvider();
      const jobsProvider = new TranslationJobsProvider();
      const translationsView = window.createTreeView("skc.translationsView", {
        treeDataProvider: translationsProvider,
        showCollapseAll: false
      });
      context.subscriptions.push(translationsView);
      context.subscriptions.push({ dispose: () => translationsProvider.dispose() });
      const jobsView = window.createTreeView("skc.translationJobsView", {
        treeDataProvider: jobsProvider,
        showCollapseAll: false
      });
      context.subscriptions.push(jobsView);
      context.subscriptions.push({ dispose: () => jobsProvider.dispose() });

      context.subscriptions.push(commands.registerCommand(
        "skc.translateFile",
        async (item?: SourceFileItem | TargetLanguageItem) => {
          if (item instanceof SourceFileItemClass) {
            await translateFile(item.resourceUri, channel, item.workspaceFolder);
            translationsProvider.refresh();
          } else if (item instanceof TargetLanguageItemClass) {
            await translateFile(item.sourceFile.resourceUri, channel, item.sourceFile.workspaceFolder, item.language);
            translationsProvider.refresh();
          } else {
            void window.showWarningMessage("Please select a file from the Translations view.");
          }
        }
      ));
      context.subscriptions.push(commands.registerCommand(
        "skc.createTranslationFile",
        async (sourceFile?: SourceFileItem, language?: string) => {
          if (sourceFile && language) {
            await createTranslationFile(sourceFile.resourceUri, language, channel);
            translationsProvider.refresh();
          }
        }
      ));
      context.subscriptions.push(commands.registerCommand(
        "skc.cancelTranslationJob",
        async (item?: InstanceType<typeof TranslationJobItem>) => {
          if (!(item instanceof TranslationJobItem)) {
            void window.showWarningMessage("Please select a translation job from the Translation Jobs section.");
            return;
          }

          const choice = await window.showWarningMessage(
            `Cancel and delete Azure job ${item.job.jobId}? The local XLF file will not be changed.`,
            { modal: true },
            "Cancel Azure Job"
          );
          if (choice !== "Cancel Azure Job") return;

          const cleaned = await cancelTrackedJob(item.job, channel);
          if (cleaned) {
            translationsProvider.refresh();
            jobsProvider.refresh();
            void window.showInformationMessage(`Azure translation job ${item.job.jobId} was cancelled and deleted.`);
          } else {
            void window.showErrorMessage(`Could not cancel Azure translation job ${item.job.jobId}.`);
          }
        }
      ));
      context.subscriptions.push(commands.registerCommand(
        "skc.addLanguage",
        async (sourceFile?: SourceFileItem) => {
          if (!(sourceFile instanceof SourceFileItemClass)) {
            void window.showWarningMessage("Please select a source file from the Translations view.");
            return;
          }
          const COMMON_LOCALES = [
            { label: "pt-PT", description: "Portuguese (Portugal)" },
            { label: "pt-BR", description: "Portuguese (Brazil)" },
            { label: "es-ES", description: "Spanish (Spain)" },
            { label: "fr-FR", description: "French (France)" },
            { label: "de-DE", description: "German (Germany)" },
            { label: "nl-NL", description: "Dutch (Netherlands)" },
            { label: "it-IT", description: "Italian (Italy)" },
            { label: "da-DK", description: "Danish (Denmark)" },
            { label: "sv-SE", description: "Swedish (Sweden)" },
            { label: "nb-NO", description: "Norwegian Bokmål (Norway)" },
            { label: "fi-FI", description: "Finnish (Finland)" },
            { label: "pl-PL", description: "Polish (Poland)" },
            { label: "cs-CZ", description: "Czech (Czech Republic)" },
            { label: "hu-HU", description: "Hungarian (Hungary)" },
            { label: "ro-RO", description: "Romanian (Romania)" },
            { label: "zh-CN", description: "Chinese (Simplified)" },
            { label: "ja-JP", description: "Japanese (Japan)" },
            { label: "ko-KR", description: "Korean (South Korea)" },
            { label: "ru-RU", description: "Russian (Russia)" },
          ];
          const picked = await window.showQuickPick(COMMON_LOCALES, {
            placeHolder: "Select language or type a locale code (e.g. fr-FR)",
            matchOnDescription: true,
          });
          if (!picked) return;
          const srcPath = sourceFile.resourceUri.fsPath;
          const outName = path.basename(srcPath).replace(".g.xlf", `.${picked.label}.xlf`);
          const outPath = path.join(path.dirname(srcPath), outName);
          try {
            await fs.access(outPath);
            void window.showWarningMessage(`Translation file already exists: ${outName}`);
            return;
          } catch {
            // file does not exist — proceed
          }
          await createTranslationFile(sourceFile.resourceUri, picked.label, channel);
          translationsProvider.refresh();
        }
      ));
      context.subscriptions.push(commands.registerCommand("skc.refreshTranslations", () => {
        translationsProvider.refresh();
        jobsProvider.refresh();
      }));
      context.subscriptions.push(commands.registerCommand(
        "skc.openTransUnit",
        async (fileUri: Uri, unitId: string) => {
          try {
            const document = await workspace.openTextDocument(fileUri);
            const editor = await window.showTextDocument(document);
            const text = document.getText();
            const searchPattern = new RegExp(`<trans-unit\\s+id="${unitId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`, 'i');
            const match = searchPattern.exec(text);
            if (match) {
              const position = document.positionAt(match.index);
              const range = new Range(position, position);
              editor.selection = new Selection(position, position);
              editor.revealRange(range, TextEditorRevealType.InCenter);
            } else {
              void window.showWarningMessage(`Could not find translation unit with ID: ${unitId}`);
            }
          } catch (err) {
            void window.showErrorMessage(`Failed to open translation unit: ${err}`);
          }
        }
      ));
      context.subscriptions.push(commands.registerCommand(
        "skc.filterUntranslated",
        async (item: TargetLanguageItem) => {
          try {
            const document = await workspace.openTextDocument(item.resourceUri);
            await window.showTextDocument(document);
            await commands.executeCommand("editor.actions.findWithArgs", {
              searchString: '(?:state\\s*=\\s*["\'](?:needs-translation|needs-review-translation|needs-adaptation|new)["\']|\\[NAB\\s*:\\s*(?:NOT\\s+TRANSLATED|SUGGESTION|REVIEW)\\]|<target(?:\\s[^>]*)?\\s*/>|<target(?:\\s[^>]*)?>\\s*</target>)',
              isRegex: true,
              matchWholeWord: false,
              isCaseSensitive: false
            });
          } catch (err) {
            void window.showErrorMessage(`Failed to filter untranslated units: ${err}`);
          }
        }
      ));
      context.subscriptions.push(commands.registerCommand(
        "skc.configureTranslationUrl",
        async () => {
          const cfg = workspace.getConfiguration("skc");
          const currentUrl = cfg.get<string>("azureFunctionUrl", "");
          const url = await window.showInputBox({
            prompt: "Enter the Azure Translation Function URL",
            placeHolder: "https://your-function.azurewebsites.net/api/github-webhook",
            value: currentUrl,
            ignoreFocusOut: true,
            validateInput: (value) => {
              if (!value.trim()) return "URL cannot be empty";
              try {
                new URL(value);
                return null;
              } catch {
                return "Please enter a valid URL";
              }
            }
          });
          if (url !== undefined) {
            await cfg.update("azureFunctionUrl", url.trim(), true);
            void window.showInformationMessage("Azure Translation Function URL saved.");
          }
        }
      ));

      registerTranslationTools(context, channel);

      void showNewsIfNeeded(context, channel, currentVersion, isNewVersion).catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        channel.appendLine(`[SKC] News notification failed: ${msg}`);
      });
    })();
  });
}

async function applyPresets(
  context: ExtensionContext,
  channel: OutputChannel,
  silent: boolean
): Promise<void> {
  const cfg = workspace.getConfiguration("skc");
  const skipInstalled = cfg.get<boolean>("skipInstalledExtensions", true);
  const presetPath = cfg.get<string>("presetFilePath", "").trim();
  const mcpPath = cfg.get<string>("mcpFilePath", "").trim();
  const extensionsPath = cfg.get<string>("extensionsFilePath", "").trim();
  const installSkillsOnApply = cfg.get<boolean>("installSkillsOnApplyPresets", true);
  const bcQualityUpdateOnApply = cfg.get<boolean>("bcQualityUpdateOnApply", false);

  channel.appendLine(`[SKC] Applying presets...`);
  channel.appendLine(`[SKC] Preset path: ${presetPath || "(empty)"}`);
  channel.appendLine(`[SKC] MCP path: ${mcpPath || "(empty)"}`);
  channel.appendLine(`[SKC] Extensions path: ${extensionsPath || "(empty)"}`);

  const { settings, extensions: presetExtensions } = await readPresetFile(presetPath, context, channel);
  const { servers: presetMcpServers, inputs: presetMcpInputs } = await readMcpFile(mcpPath, context, channel);
  const overlay = presetMcpServers ? await readPrivateMcpOverlay(channel) : { servers: [], inputs: [] };
  const presetMcpIds = new Set(presetMcpServers?.map(s => (isRecord(s) ? s.id : undefined)));
  const mcpServersRaw = presetMcpServers && [
    ...presetMcpServers,
    ...overlay.servers.filter(s => isRecord(s) && !presetMcpIds.has(s.id))
  ];
  const mcpInputs = mergeInputs(presetMcpInputs ?? [], overlay.inputs);
  const mcpServers = mcpServersRaw?.filter(server => {
    if (!hasUnusableUrl(server)) return true;
    const id = isRecord(server) && typeof server.id === "string" ? server.id : "(unnamed)";
    channel.appendLine(`[SKC] Skipping preset MCP server "${id}" — its url is an unreplaced placeholder and would break MCP discovery.`);
    return false;
  });
  const vscodeMcpServers = nativeBusinessCentralMcpProviderAvailable
    ? mcpServers?.filter(server => !isBusinessCentralPresetServer(server))
    : mcpServers;
  const extraExtensions = await readExtensionsFile(extensionsPath, context, channel);

  const settingsToApply = settings ? { ...settings } : {};
  channel.appendLine(`[SKC] Loaded ${Object.keys(settingsToApply).length} settings from preset file.`);
  const removeMcpsNotInPreset = cfg.get<boolean>("removeMcpsNotInPreset", true);
  const mcpServersToApply = resolveMcpServersToApply(vscodeMcpServers, removeMcpsNotInPreset, channel);
  if (mcpServersToApply !== undefined) {
    settingsToApply["mcp.servers"] = mcpServersArrayToObject(mcpServersToApply);
    channel.appendLine(`[SKC] Set mcp.servers to ${mcpServersToApply.length} server(s) as object (preset only: ${removeMcpsNotInPreset}).`);
  }
  const presetEntries: ExtensionEntry[] = (presetExtensions ?? []).map(id => ({ id }));
  const extraEntries: ExtensionEntry[] = extraExtensions ?? [];
  const byExtId = new Map<string, ExtensionEntry>();
  for (const e of presetEntries) byExtId.set(e.id, e);
  for (const e of extraEntries) byExtId.set(e.id, e);
  const extensionsToInstall = Array.from(byExtId.values());

  const uninstallRemoved = cfg.get<boolean>("uninstallExtensionsRemovedFromPreset", false);
  await uninstallExtensionsRemovedFromPreset(context, channel, extensionsToInstall, uninstallRemoved);

  await ensureExtensions(channel, skipInstalled, extensionsToInstall);
  await context.globalState.update(STATE_LAST_EXTENSION_IDS_KEY, extensionsToInstall.map(e => e.id));

  await applySettings(channel, settingsToApply);
  const writeVSCodeMcpFile = cfg.get<boolean>("writeVSCodeMcpFile", true);
  if (writeVSCodeMcpFile && mcpServersToApply !== undefined) {
    await writeVSCodeMcpFileIfNeeded(context, channel, mcpServersToApply, mcpInputs);
  }
  if (cfg.get<boolean>("writeCopilotCliMcpFile", true) && mcpServers !== undefined) {
    try {
      const { getCopilotCliHome, writeCopilotCliMcpFile } = await import("./copilotCli");
      const copilotHome = getCopilotCliHome();
      await writeCopilotCliMcpFile(copilotHome, mcpServers.filter(server => !usesRetiredPackage(server)), message => channel.appendLine(message));
      if (installSkillsOnApply) {
        if (copilotHome !== path.join(os.homedir(), ".copilot")) {
          await installSkills(context, channel, path.join(copilotHome, "skills"));
          await installAgents(context, channel, path.join(copilotHome, "agents"));
        }
        await installInstructions(context, channel, path.join(copilotHome, "instructions"));
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      channel.appendLine(`[SKC] Copilot CLI setup failed: ${message}`);
      if (!silent) void window.showWarningMessage(`SKC Copilot CLI setup failed: ${message}`);
    }
  }
  if (installSkillsOnApply) {
    await installSkills(context, channel);
    await installAgents(context, channel);
    await installInstructions(context, channel);
  }

  if (bcQualityUpdateOnApply) {
    await updateBcQuality(context, channel, true, silent);
  }

  await context.globalState.update(STATE_KEY, true);
  const currentVersion = (context.extension?.packageJSON?.version as string | undefined) ?? undefined;
  if (currentVersion) {
    await context.globalState.update(STATE_VERSION_KEY, currentVersion);
  }

  if (!silent) {
    void window.showInformationMessage("SKC presets applied.");
  }
}

type BcQualityUpdateResult = { success: boolean; fallback: boolean; message: string };

async function updateBcQuality(context: ExtensionContext, channel: OutputChannel, live: boolean, silent: boolean): Promise<BcQualityUpdateResult> {
  const scriptPath = path.join(context.extensionPath, "scripts", "sync-bcquality.js");
  const bundledSource = path.join(context.extensionPath, "skills", "bcquality");
  const target = path.join(os.homedir(), ".copilot", "skills", "bcquality");
  if (!(await pathExists(scriptPath))) {
    const message = `BCQuality sync script not found at ${scriptPath}.`;
    channel.appendLine(`[SKC] ${message}`);
    return { success: false, fallback: false, message };
  }

  const args = [scriptPath, "--target", target, "--source", bundledSource];
  if (live) args.push("--live");
  channel.appendLine(`[SKC] ${live ? "Downloading and validating" : "Refreshing"} BCQuality snapshot...`);
  const result = await runNodeScript(args, context.extensionPath);
  for (const line of result.output.split(/\r?\n/).filter(Boolean)) channel.appendLine(`[BCQuality] ${line}`);
  const fallback = result.output.includes("BCQUALITY_SYNC_STATUS=fallback");
  if (result.code === 0) {
    channel.appendLine(`[SKC] BCQuality snapshot ${fallback ? "kept using offline fallback" : "updated"}.`);
    return { success: true, fallback, message: "" };
  }

  const message = result.output.trim().split(/\r?\n/).filter(Boolean).pop() || "The sync process exited with an error.";
  channel.appendLine(`[SKC] BCQuality snapshot update failed: ${message}`);
  if (!silent) channel.appendLine("[SKC] Run the bundled refresh option after checking the BCQuality Output channel for details.");
  return { success: false, fallback: false, message };
}

function runNodeScript(args: string[], cwd: string): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd, windowsHide: true });
    let output = "";
    child.stdout.on("data", (chunk: Buffer | string) => { output += chunk.toString(); });
    child.stderr.on("data", (chunk: Buffer | string) => { output += chunk.toString(); });
    child.on("error", (error: Error) => { output += `${error.message}\n`; resolve({ code: 1, output }); });
    child.on("close", (code) => { resolve({ code: code ?? 1, output }); });
  });
}

/**
 * Returns the mcp.servers value to apply: preset only (optionally removing others), or preset merged with existing.
 * Existing MCP servers (by id) are never replaced; preset is used only for servers that do not already exist.
 */
function resolveMcpServersToApply(
  presetMcpServers: unknown[] | undefined,
  removeOthers: boolean,
  channel: OutputChannel
): unknown[] | undefined {
  if (!Array.isArray(presetMcpServers)) {
    return undefined;
  }
  const config = workspace.getConfiguration();
  const current = config.get<unknown>("mcp.servers");
  const currentList: unknown[] = Array.isArray(current)
    ? current
    : isRecord(current)
      ? Object.entries(current).map(([key, val]) =>
        isRecord(val) ? (typeof (val as Record<string, unknown>).id === "string" ? val : { ...val, id: key }) : { id: key }
      )
      : [];
  const currentById = new Map<string, unknown>();
  for (const entry of currentList) {
    if (entry && typeof entry === "object" && "id" in entry) {
      const id = (entry as { id: string }).id;
      if (id) currentById.set(id, entry);
    }
  }
  const presetIds = new Set(
    presetMcpServers.map((s) => (s && typeof s === "object" && "id" in s ? (s as { id: string }).id : undefined)).filter(Boolean)
  );
  const merged: unknown[] = [];
  let keptExisting = 0;
  for (const presetServer of presetMcpServers) {
    const id = presetServer && typeof presetServer === "object" && "id" in presetServer ? (presetServer as { id: string }).id : undefined;
    if (id && currentById.has(id)) {
      merged.push(currentById.get(id));
      keptExisting++;
    } else {
      merged.push(presetServer);
    }
  }
  if (!removeOthers) {
    for (const entry of currentList) {
      if (entry && typeof entry === "object" && "id" in entry) {
        const id = (entry as { id: string }).id;
        if (id && !presetIds.has(id)) merged.push(entry);
      }
    }
  }
  channel.appendLine(`[SKC] Merged MCP: ${presetMcpServers.length} preset (${keptExisting} existing kept)${!removeOthers ? ` + extras` : ""}.`);
  return merged;
}

async function applySettings(
  channel: OutputChannel,
  settings: Record<string, unknown>
): Promise<void> {
  const config = workspace.getConfiguration();

  const settingsCount = Object.keys(settings).length;
  channel.appendLine(`[SKC] Applying ${settingsCount} settings...`);

  if (settingsCount === 0) {
    channel.appendLine(`[SKC] WARNING: No settings to apply! Check if preset file was loaded correctly.`);
    return;
  }

  let updatedCount = 0;
  let skippedCount = 0;
  let errorCount = 0;

  for (const [key, value] of Object.entries(settings)) {
    // Try to get current value - if it exists, the setting is known
    const current = config.get(key, undefined);
    const knownSetting = current !== undefined || config.has(key);

    if (!knownSetting) {
      channel.appendLine(`[SKC] ${key} is not recognized by VS Code; skipping.`);
      skippedCount++;
      continue;
    }

    const unchanged = JSON.stringify(current) === JSON.stringify(value);

    if (unchanged) {
      channel.appendLine(`[SKC] ${key} already set to target value; skipping.`);
      skippedCount++;
      continue;
    }

    const isSensitive = key === "mcp.servers";
    if (!isSensitive) {
      channel.appendLine(`[SKC] Updating ${key} from ${JSON.stringify(current)} to ${JSON.stringify(value)}.`);
    } else {
      channel.appendLine(`[SKC] Updating ${key} (secrets applied, not logged).`);
    }
    try {
      await config.update(key, value, ConfigurationTarget.Global);

      // Verify the setting was actually written
      const verifyValue = config.get(key, undefined);
      const matches = JSON.stringify(verifyValue) === JSON.stringify(value);

      if (matches) {
        channel.appendLine(`[SKC] Successfully updated ${key}.`);
        updatedCount++;
      } else if (!isSensitive) {
        channel.appendLine(`[SKC] WARNING: ${key} was updated but verification failed. Expected: ${JSON.stringify(value)}, Got: ${JSON.stringify(verifyValue)}`);
        errorCount++;
      } else {
        channel.appendLine(`[SKC] WARNING: ${key} was updated but verification failed (value not logged).`);
        errorCount++;
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      channel.appendLine(`[SKC] ERROR: Failed to update ${key}: ${message}`);
      errorCount++;
    }
  }

  channel.appendLine(`[SKC] Settings summary: ${updatedCount} updated, ${skippedCount} skipped, ${errorCount} errors.`);

  // Final verification - verify a few sample settings were actually written
  if (updatedCount > 0) {
    channel.appendLine(`[SKC] Verifying settings were written to settings.json...`);
    const sampleKeys = Object.keys(settings).slice(0, 3); // Check first 3 settings
    for (const key of sampleKeys) {
      const finalValue = config.get(key, undefined);
      const expectedValue = settings[key];
      const matches = JSON.stringify(finalValue) === JSON.stringify(expectedValue);
      const sensitive = key === "mcp.servers";
      if (matches) {
        channel.appendLine(`[SKC] ✓ Verified: ${key} is set correctly`);
      } else if (sensitive) {
        channel.appendLine(`[SKC] ✗ Warning: ${key} verification failed (value not logged).`);
      } else {
        channel.appendLine(`[SKC] ✗ Warning: ${key} verification failed. Expected: ${JSON.stringify(expectedValue)}, Got: ${JSON.stringify(finalValue)}`);
      }
    }
    channel.appendLine(`[SKC] Note: Settings file location: %APPDATA%\\Code\\User\\settings.json (Windows)`);
  }
}

async function installSkills(
  context: ExtensionContext,
  channel: OutputChannel,
  targetRoot = path.join(os.homedir(), ".copilot", "skills")
): Promise<void> {
  const cfg = workspace.getConfiguration("skc");
  const overwriteExisting = cfg.get<boolean>("overwriteExistingSkills", false);

  const sourceRoot = path.join(context.extensionPath, "skills");

  if (!(await pathExists(sourceRoot))) {
    channel.appendLine(`[SKC] Skills folder not found at ${sourceRoot}; skipping skill install.`);
    return;
  }

  await fs.mkdir(targetRoot, { recursive: true });
  const entries = await fs.readdir(sourceRoot, { withFileTypes: true });
  const skillDirs = entries.filter((entry) => entry.isDirectory());

  if (skillDirs.length === 0) {
    channel.appendLine(`[SKC] No skills found in ${sourceRoot}; skipping skill install.`);
    return;
  }

  channel.appendLine(`[SKC] Installing ${skillDirs.length} skill bundle(s) to ${targetRoot}...`);
  let installedCount = 0;
  let skippedCount = 0;

  for (const dir of skillDirs) {
    const src = path.join(sourceRoot, dir.name);
    const dest = path.join(targetRoot, dir.name);

    const destExists = await pathExists(dest);
    if (destExists && !overwriteExisting) {
      channel.appendLine(`[SKC] Skill '${dir.name}' already exists; skipping (set skc.overwriteExistingSkills to overwrite).`);
      skippedCount++;
      continue;
    }

    await copyDirectory(src, dest);
    channel.appendLine(`[SKC] ${destExists ? "Updated" : "Installed"} skills from ${dir.name}.`);
    installedCount++;
  }

  channel.appendLine(`[SKC] Skills summary: ${installedCount} installed/updated, ${skippedCount} skipped.`);
}

async function installAgents(
  context: ExtensionContext,
  channel: OutputChannel,
  targetRoot = path.join(os.homedir(), ".copilot", "agents")
): Promise<void> {
  const cfg = workspace.getConfiguration("skc");
  const overwriteExisting = cfg.get<boolean>("overwriteExistingSkills", false);

  const sourceRoot = path.join(context.extensionPath, "agents");

  if (!(await pathExists(sourceRoot))) {
    channel.appendLine(`[SKC] Agents folder not found at ${sourceRoot}; skipping agent install.`);
    return;
  }

  await fs.mkdir(targetRoot, { recursive: true });

  const agentFiles = await fs.readdir(sourceRoot, { withFileTypes: true });
  // Source files use .agent.md (VS Code format). Cursor expects plain .md — strip the '.agent' part.
  const mdFiles = agentFiles.filter((f) => f.isFile() && f.name.endsWith(".md"));

  let installedCount = 0;
  let skippedCount = 0;

  for (const file of mdFiles) {
    const src = path.join(sourceRoot, file.name);
    const destName = file.name;
    const dest = path.join(targetRoot, destName);

    const destExists = await pathExists(dest);
    if (destExists && !overwriteExisting) {
      channel.appendLine(`[SKC] Agent '${destName}' already exists; skipping (set skc.overwriteExistingSkills to overwrite).`);
      skippedCount++;
      continue;
    }

    await fs.copyFile(src, dest);
    channel.appendLine(`[SKC] ${destExists ? "Updated" : "Installed"} agent ${destName}.`);
    installedCount++;
  }

  if (installedCount === 0 && skippedCount === 0) {
    channel.appendLine(`[SKC] No agent files found in ${sourceRoot}.`);
    return;
  }

  channel.appendLine(`[SKC] Agents summary: ${installedCount} installed/updated, ${skippedCount} skipped.`);

  await ensureCopilotAgentsPath(channel);
}

/**
 * Installs the shipped instruction files into the active profile's `prompts` folder
 * (e.g. %APPDATA%\Code\User\prompts on Windows), which VS Code reads for user-level
 * `.instructions.md` files. Unlike agents, these apply to every chat, including the
 * default one, which is where context hygiene has to hold.
 *
 * Existing files are left alone unless skc.overwriteExistingSkills is set.
 */
async function installInstructions(
  context: ExtensionContext,
  channel: OutputChannel,
  targetRoot = path.join(path.resolve(context.globalStorageUri.fsPath, "..", ".."), "prompts")
): Promise<void> {
  const cfg = workspace.getConfiguration("skc");
  const overwriteExisting = cfg.get<boolean>("overwriteExistingSkills", false);

  const sourceRoot = path.join(context.extensionPath, "instructions");
  if (!(await pathExists(sourceRoot))) {
    channel.appendLine(`[SKC] Instructions folder not found at ${sourceRoot}; skipping instruction install.`);
    return;
  }

  // globalStorageUri is …/User/globalStorage/<extId>, so two levels up is the profile root.
  await fs.mkdir(targetRoot, { recursive: true });

  const entries = await fs.readdir(sourceRoot, { withFileTypes: true });
  const files = entries.filter((f) => f.isFile() && f.name.endsWith(".instructions.md"));

  let installedCount = 0;
  let skippedCount = 0;

  for (const file of files) {
    const dest = path.join(targetRoot, file.name);
    const destExists = await pathExists(dest);
    if (destExists && !overwriteExisting) {
      channel.appendLine(`[SKC] Instructions '${file.name}' already exist; skipping (set skc.overwriteExistingSkills to overwrite).`);
      skippedCount++;
      continue;
    }
    await fs.copyFile(path.join(sourceRoot, file.name), dest);
    channel.appendLine(`[SKC] ${destExists ? "Updated" : "Installed"} instructions ${file.name}.`);
    installedCount++;
  }

  if (installedCount === 0 && skippedCount === 0) {
    channel.appendLine(`[SKC] No instruction files found in ${sourceRoot}.`);
    return;
  }

  channel.appendLine(`[SKC] Instructions summary: ${installedCount} installed/updated, ${skippedCount} skipped.`);
}

async function ensureCopilotAgentsPath(channel: OutputChannel): Promise<void> {
  try {
    const config = workspace.getConfiguration("chat");
    const current = config.get<Record<string, boolean>>("agentFilesLocations", {});
    const key = "~/.copilot/agents";
    if (current[key]) return;
    const updated = { ...current, [key]: true };
    await config.update("agentFilesLocations", updated, ConfigurationTarget.Global);
    channel.appendLine(`[SKC] Added chat.agentFilesLocations: ${key}`);
  } catch (e) {
    channel.appendLine(`[SKC] Note: Could not update chat.agentFilesLocations: ${e}`);
  }
}

async function copyDirectory(source: string, target: string): Promise<void> {
  await fs.mkdir(target, { recursive: true });
  const entries = await fs.readdir(source, { withFileTypes: true });

  for (const entry of entries) {
    if (entry.name === "__pycache__" || entry.name === ".git") {
      continue;
    }

    const srcPath = path.join(source, entry.name);
    const destPath = path.join(target, entry.name);

    if (entry.isDirectory()) {
      await copyDirectory(srcPath, destPath);
      continue;
    }

    if (entry.isFile()) {
      if (entry.name.endsWith(".pyc")) {
        continue;
      }
      await fs.copyFile(srcPath, destPath);
    }
  }
}

/**
 * If enabled, uninstalls any installed extension that is not in the current preset list.
 * The preset list is the single source of truth; only SKC Workstation Tools is always kept.
 * Built-in extensions are skipped (they cannot be uninstalled).
 */
async function uninstallExtensionsRemovedFromPreset(
  context: ExtensionContext,
  channel: OutputChannel,
  extensionsToInstall: ExtensionEntry[],
  enabled: boolean
): Promise<void> {
  if (!enabled) {
    return;
  }
  const allowedSet = new Set(extensionsToInstall.map(e => e.id));
  const myId = context.extension?.id;
  // Snapshot list so we don't iterate over a changing array (e.g. if uninstall triggers updates)
  const allExtensions = [...extensions.all];
  for (const ext of allExtensions) {
    if (ext.id === myId || allowedSet.has(ext.id)) {
      continue;
    }
    // Skip built-in extensions (they cannot be uninstalled; path typically under app's resources/extensions)
    const extPath = ext.extensionPath ?? "";
    if (extPath.includes(`${path.sep}resources${path.sep}`) || extPath.includes(`${path.sep}app${path.sep}extensions${path.sep}`)) {
      continue;
    }
    channel.appendLine(`[SKC] Uninstalling ${ext.id} (not in preset list)...`);
    try {
      await commands.executeCommand("workbench.extensions.uninstallExtension", ext);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/built-in|Built-in|cannot be uninstalled/i.test(msg)) {
        channel.appendLine(`[SKC] Skipping built-in extension ${ext.id} (cannot be uninstalled).`);
      } else {
        channel.appendLine(`[SKC] Failed to uninstall ${ext.id}: ${msg}`);
      }
    }
  }
}

async function ensureExtensions(
  channel: OutputChannel,
  skipInstalled: boolean,
  extensionsToInstall: ExtensionEntry[]
): Promise<void> {
  for (const entry of extensionsToInstall) {
    const isInstalled = extensions.getExtension(entry.id) !== undefined;

    if (isInstalled && skipInstalled) {
      channel.appendLine(`[SKC] ${entry.id} already installed; skipping.`);
      continue;
    }

    channel.appendLine(`[SKC] Installing ${entry.id}${entry.preRelease ? " (pre-release)" : ""}...`);
    await commands.executeCommand(
      "workbench.extensions.installExtension",
      entry.id,
      entry.preRelease ? { installPreReleaseVersion: true } : undefined
    );
  }
}

export function deactivate(): void {
  // Nothing to clean up.
}

type PresetFileShape = {
  settings?: Record<string, unknown>;
  extensions?: unknown;
};

type ExtensionsFileShape = {
  extensions?: unknown;
};

type ExtensionEntry = { id: string; preRelease?: boolean };

async function readPresetFile(
  presetPath: string | undefined,
  context: ExtensionContext,
  channel: OutputChannel
): Promise<{ settings?: Record<string, unknown>; extensions?: string[] }> {
  if (!presetPath) {
    return {};
  }

  const resolvedPath = await resolvePath(presetPath, context);
  if (!resolvedPath) {
    channel.appendLine(`[SKC] Unable to resolve preset path '${presetPath}'; no presets applied.`);
    return {};
  }

  try {
    const raw = await fs.readFile(resolvedPath, "utf8");
    const parsed: PresetFileShape = JSON.parse(raw);

    const settings =
      parsed.settings && typeof parsed.settings === "object" && !Array.isArray(parsed.settings)
        ? parsed.settings
        : undefined;
    const extensions =
      Array.isArray(parsed.extensions) && parsed.extensions.every((e) => typeof e === "string")
        ? (parsed.extensions as string[])
        : undefined;

    channel.appendLine(`[SKC] Loaded preset file from ${resolvedPath}.`);
    return { settings, extensions };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    channel.appendLine(`[SKC] Failed to read preset file at ${resolvedPath}: ${message}`);
    return {};
  }
}

async function readMcpFile(
  mcpPath: string | undefined,
  context: ExtensionContext,
  channel: OutputChannel
): Promise<{ servers?: unknown[]; inputs?: unknown[] }> {
  if (!mcpPath) {
    return {};
  }

  const resolvedPath = await resolvePath(mcpPath, context);
  if (!resolvedPath) {
    channel.appendLine(`[SKC] Unable to resolve MCP path '${mcpPath}'; keeping existing mcp.servers.`);
    return {};
  }

  try {
    const raw = await fs.readFile(resolvedPath, "utf8");
    const parsed: unknown = JSON.parse(raw);

    const servers =
      isRecord(parsed) && Array.isArray(parsed.servers)
        ? (parsed.servers as unknown[])
        : isRecord(parsed) && isRecord(parsed.servers)
          ? convertMcpServersObjectToArray(parsed.servers as Record<string, unknown>, resolvedPath, channel)
          : Array.isArray(parsed)
            ? parsed
            : undefined;

    const inputs = isRecord(parsed) && Array.isArray(parsed.inputs)
      ? (parsed.inputs as unknown[])
      : undefined;

    if (!servers) {
      channel.appendLine(
        `[SKC] MCP file at ${resolvedPath} did not contain a recognized 'servers' format; leaving mcp.servers unchanged.`
      );
      return {};
    }

    channel.appendLine(`[SKC] Loaded MCP servers from ${resolvedPath}${inputs ? ` (${inputs.length} input(s))` : ""}.`);
    return { servers, inputs };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    channel.appendLine(`[SKC] Failed to read MCP file at ${resolvedPath}: ${message}`);
    return {};
  }
}

/**
 * Reads MCP servers that must not live in this public repo (e.g. the internal gateway) from a
 * private GitHub file, using the user's own GitHub sign-in. Users without access get nothing.
 * Only remote https servers are accepted, so the overlay can never make a machine run a command.
 */
async function readPrivateMcpOverlay(channel: OutputChannel): Promise<{ servers: unknown[]; inputs: unknown[] }> {
  const none = { servers: [], inputs: [] };
  const location = workspace.getConfiguration("skc").get<string>("privateMcpOverlay", "").trim();
  if (!location) {
    return none;
  }
  const match = /^([\w.-]+)\/([\w.-]+)\/([\w./-]+\.json)$/.exec(location);
  if (!match || match[3].split("/").includes("..")) {
    channel.appendLine(`[SKC] Private MCP overlay: '${location}' is not <owner>/<repo>/<path>.json; skipped.`);
    return none;
  }
  const [, owner, repo, filePath] = match;

  try {
    // Not silent: without a session VS Code shows a sign-in request in the Accounts menu instead of a prompt.
    const session = await authentication.getSession("github", ["repo"], { createIfNone: false });
    if (!session) {
      channel.appendLine("[SKC] Private MCP overlay: not signed in to GitHub; skipped.");
      return none;
    }

    const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${filePath}`, {
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        Accept: "application/vnd.github.raw+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "skc-vscode-extension"
      },
      signal: AbortSignal.timeout(15_000)
    });
    if (response.status === 403 || response.status === 404) {
      // SAML-enforced orgs answer with "X-GitHub-SSO: required; url=<authorize link>" until the token is authorized.
      const ssoUrl = /required;\s*url=(https:\/\/github\.com\/\S+)/i.exec(response.headers.get("x-github-sso") ?? "")?.[1];
      if (ssoUrl) {
        channel.appendLine(`[SKC] Private MCP overlay: GitHub sign-in of ${session.account.label} is not authorized for ${owner} single sign-on; skipped.`);
        void window
          .showInformationMessage(`SKC: authorize your GitHub sign-in for ${owner} single sign-on to get the internal MCP servers, then run "Apply Presets" again.`, "Authorize")
          .then(choice => (choice === "Authorize" ? env.openExternal(Uri.parse(ssoUrl)) : undefined));
        return none;
      }
      channel.appendLine(`[SKC] Private MCP overlay: no access for ${session.account.label}; skipped.`);
      return none;
    }
    if (!response.ok) {
      channel.appendLine(`[SKC] Private MCP overlay: GitHub returned HTTP ${response.status}; skipped.`);
      return none;
    }

    const parsed: unknown = JSON.parse(await response.text());
    const rawServers = isRecord(parsed) && isRecord(parsed.servers)
      ? convertMcpServersObjectToArray(parsed.servers, location, channel) ?? []
      : [];
    const servers = rawServers.filter(server => {
      const ok = isRecord(server) && server.type === "http" && typeof server.url === "string" && /^https:\/\//i.test(server.url);
      if (!ok) {
        const id = isRecord(server) ? String(server.id) : "(unnamed)";
        channel.appendLine(`[SKC] Private MCP overlay: ignored "${id}" — only https remote servers are allowed.`);
      }
      return ok;
    });
    const inputs = isRecord(parsed) && Array.isArray(parsed.inputs) ? parsed.inputs : [];

    channel.appendLine(`[SKC] Private MCP overlay: loaded ${servers.length} server(s).`);
    return { servers, inputs };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    channel.appendLine(`[SKC] Private MCP overlay: failed (${message}); skipped.`);
    return none;
  }
}

function convertMcpServersObjectToArray(
  mcpServers: Record<string, unknown>,
  sourcePath: string,
  channel: OutputChannel
): unknown[] | undefined {
  const result: unknown[] = [];

  for (const [id, cfg] of Object.entries(mcpServers)) {
    if (!isRecord(cfg)) {
      channel.appendLine(
        `[SKC] MCP file at ${sourcePath} contains non-object mcpServers entry for ${JSON.stringify(id)}; skipping.`
      );
      continue;
    }

    const server: Record<string, unknown> = { ...cfg };
    if (typeof server.id !== "string") {
      server.id = id;
    }

    result.push(server);
  }

  return result.length > 0 ? result : undefined;
}

async function readExtensionsFile(
  extensionsPath: string | undefined,
  context: ExtensionContext,
  channel: OutputChannel
): Promise<ExtensionEntry[] | undefined> {
  if (!extensionsPath) {
    return undefined;
  }

  const resolvedPath = await resolvePath(extensionsPath, context);
  if (!resolvedPath) {
    channel.appendLine(`[SKC] Unable to resolve extensions path '${extensionsPath}'; no additional extensions applied.`);
    return undefined;
  }

  try {
    const raw = await fs.readFile(resolvedPath, "utf8");
    const parsed: ExtensionsFileShape = JSON.parse(raw);
    const rawExt: unknown[] | undefined =
      parsed.extensions && Array.isArray(parsed.extensions)
        ? (parsed.extensions as unknown[])
        : Array.isArray(parsed as unknown)
          ? (parsed as unknown[])
          : undefined;

    const isValidEntry = (e: unknown): e is string | ExtensionEntry =>
      typeof e === "string" ||
      (isRecord(e) && typeof (e as ExtensionEntry).id === "string");

    const valid: ExtensionEntry[] | undefined =
      rawExt && rawExt.every(isValidEntry)
        ? rawExt.map((e): ExtensionEntry => typeof e === "string" ? { id: e } : e as ExtensionEntry)
        : undefined;

    if (!valid) {
      channel.appendLine(
        `[SKC] Extensions file at ${resolvedPath} did not contain a valid extensions array; ignoring.`
      );
      return undefined;
    }

    channel.appendLine(`[SKC] Loaded extensions from ${resolvedPath}.`);
    return valid;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    channel.appendLine(`[SKC] Failed to read extensions file at ${resolvedPath}: ${message}`);
    return undefined;
  }
}

/**
 * Writes MCP servers to the Cursor user path (e.g. %USERPROFILE%\.cursor\mcp.json on Windows)
 * in Cursor's expected format ({ "mcpServers": { "id": { ...config } } }).
 * Existing MCP servers in the file are never replaced; new entries are added only for servers not already present.
 */
/**
 * Writes MCP servers to the VS Code user mcp.json file
 * (e.g. %APPDATA%\Code - Insiders\User\mcp.json on Windows)
 * using the VS Code format: { "servers": { "name": { ...config (no id field) } }, "inputs": [...] }.
 *
 * Existing entries are preserved; old numeric-key entries created by previous versions are
 * migrated to use the server name as key. Only new servers are added; existing preset
 * servers already in the file are left unchanged.
 */
async function writeVSCodeMcpFileIfNeeded(
  context: ExtensionContext,
  channel: OutputChannel,
  mcpServers: unknown[],
  presetInputs?: unknown[]
): Promise<void> {
  // Derive VS Code User directory: globalStorageUri is …/User/globalStorage/<extId>
  const userDir = path.resolve(context.globalStorageUri.fsPath, "..", "..");
  const mcpFilePath = path.join(userDir, "mcp.json");

  const existingServers: Record<string, unknown> = {};
  let existingInputs: unknown[] = [];
  try {
    const raw = await fs.readFile(mcpFilePath, "utf8");
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (isRecord(parsed.servers)) {
      // Migrate old numeric-key entries (written by previous extension versions)
      for (const [key, val] of Object.entries(parsed.servers as Record<string, unknown>)) {
        if (/^\d+$/.test(key) && isRecord(val)) {
          const innerId = typeof (val as Record<string, unknown>).id === "string"
            ? (val as Record<string, unknown>).id as string
            : null;
          if (innerId) {
            const rest = { ...(val as Record<string, unknown>) };
            delete rest.id;
            existingServers[innerId] = rest;
            channel.appendLine(`[SKC] VS Code mcp.json: migrated numeric entry "${key}" → "${innerId}".`);
            continue;
          }
        }
        existingServers[key] = val;
      }
      // Drop entries whose url never got filled in. VS Code validates every url before it
      // answers mcp/list, so one unresolved placeholder makes the whole list fail and every
      // chat in the profile hangs. Earlier versions shipped such a placeholder.
      for (const [key, val] of Object.entries(existingServers)) {
        if (hasUnusableUrl(val)) {
          delete existingServers[key];
          channel.appendLine(`[SKC] VS Code mcp.json: removed "${key}" — its url is an unreplaced placeholder and breaks MCP discovery.`);
        } else if (usesRetiredPackage(val)) {
          delete existingServers[key];
          channel.appendLine(`[SKC] VS Code mcp.json: removed "${key}" — it runs a retired package; replaced by the preset's official server.`);
        } else if (nativeBusinessCentralMcpProviderAvailable && isBusinessCentralPresetServer(val)) {
          delete existingServers[key];
          channel.appendLine(`[SKC] VS Code mcp.json: removed "${key}" — the native SKC Business Central MCP provider owns this connection.`);
        }
      }
    }
    if (Array.isArray(parsed.inputs)) {
      existingInputs = parsed.inputs;
    }
  } catch {
    // File missing or invalid — start fresh
  }

  // Merge servers: preset adds new entries; existing entries (by key) are kept unchanged
  const merged: Record<string, unknown> = { ...existingServers };
  let added = 0;
  for (const entry of mcpServers) {
    if (!isRecord(entry)) continue;
    const id = typeof entry.id === "string" ? entry.id : undefined;
    if (!id) {
      channel.appendLine(`[SKC] Skipping VS Code MCP server without id when writing ${mcpFilePath}.`);
      continue;
    }
    if (!(id in merged)) {
      const copy: Record<string, unknown> = { ...entry };
      delete copy.id;
      merged[id] = copy;
      added++;
    }
  }

  // Merge inputs: preset inputs are added if not already present (matched by id).
  // The inputs array is used by VS Code to prompt for secrets at runtime (e.g. ${input:githubToken}).
  const mergedInputs = mergeInputs(existingInputs, presetInputs ?? []);

  try {
    const content = JSON.stringify({ servers: merged, inputs: mergedInputs }, null, "\t");
    await fs.writeFile(mcpFilePath, content, "utf8");
    const count = Object.keys(merged).length;
    channel.appendLine(`[SKC] Wrote ${count} MCP server(s) and ${mergedInputs.length} input(s) to VS Code ${mcpFilePath} (${added} server(s) added).`);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    channel.appendLine(`[SKC] Failed to write VS Code MCP file ${mcpFilePath}: ${message}`);
  }
}

/**
 * Merges two inputs arrays. Preset inputs with an `id` already present in existing are skipped.
 * New preset inputs without a matching id are appended.
 */
function mergeInputs(existing: unknown[], preset: unknown[]): unknown[] {
  const existingIds = new Set(
    existing.map((e) => (isRecord(e) && typeof e.id === "string" ? e.id : undefined)).filter(Boolean)
  );
  const result = [...existing];
  for (const input of preset) {
    const inputId = isRecord(input) && typeof input.id === "string" ? input.id : undefined;
    if (inputId && existingIds.has(inputId)) continue;
    result.push(input);
  }
  return result;
}

async function resolvePath(
  configuredPath: string,
  context: ExtensionContext
): Promise<string | undefined> {
  if (!configuredPath) {
    return undefined;
  }

  if (path.isAbsolute(configuredPath)) {
    return (await pathExists(configuredPath)) ? configuredPath : undefined;
  }

  const workspaceFolder = workspace.workspaceFolders?.[0]?.uri.fsPath;
  const candidates = [
    ...(workspaceFolder ? [path.join(workspaceFolder, configuredPath)] : []),
    path.join(context.extensionPath, configuredPath)
  ];

  for (const candidate of candidates) {
    if (await pathExists(candidate)) {
      return candidate;
    }
  }

  return undefined;
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

/**
 * True when an MCP server entry declares a `url` that VS Code cannot parse — typically a
 * placeholder such as `https://<YOUR_ORG>.example.com/api/mcp` that the user never replaced.
 * VS Code rejects the entire server list when one url is invalid, so such entries must not
 * be written. Urls containing `${input:...}` / `${env:...}` are resolved by VS Code and kept.
 */
function hasUnusableUrl(entry: unknown): boolean {
  if (!isRecord(entry)) return false;
  const url = entry.url;
  if (typeof url !== "string") return false;
  if (/\$\{[^}]+\}/.test(url)) return false;
  try {
    new URL(url);
    return false;
  } catch {
    return true;
  }
}

function isBusinessCentralPresetServer(entry: unknown): boolean {
  if (!isRecord(entry)) return false;
  return entry.url === "https://mcp.businesscentral.dynamics.com";
}

// Superseded by Microsoft's hosted Business Central MCP server (https://mcp.businesscentral.dynamics.com).
const RETIRED_MCP_PACKAGES = ["bc-mcp-proxy-fisqal"];

function usesRetiredPackage(entry: unknown): boolean {
  if (!isRecord(entry) || !Array.isArray(entry.args)) return false;
  return entry.args.some(arg =>
    typeof arg === "string" &&
    RETIRED_MCP_PACKAGES.some(pkg => arg === pkg || arg.startsWith(`${pkg}@`))
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

/**
 * Converts the internal array format (entries with `id` field) to the VS Code
 * mcp.servers object format (keys = server names, no `id` inside the value).
 */
function mcpServersArrayToObject(servers: unknown[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const server of servers) {
    if (!isRecord(server)) continue;
    const id = typeof server.id === "string" ? server.id : undefined;
    if (!id) continue;
    const copy: Record<string, unknown> = { ...server };
    delete copy.id;
    result[id] = copy;
  }
  return result;
}

async function showNewsIfNeeded(
  context: ExtensionContext,
  channel: OutputChannel,
  currentVersion: string | undefined,
  isNewVersion: boolean
): Promise<void> {
  const cfg = workspace.getConfiguration("skc");
  const showNews = cfg.get<boolean>("showNewsOnStartup", true);
  const newsFilePath = cfg.get<string>("newsFilePath", "").trim();

  if (!showNews) {
    return;
  }

  // Check if news was already shown for this version
  const newsShownForVersion = context.globalState.get<string>(STATE_NEWS_SHOWN_KEY);
  const shouldShowNews = isNewVersion || newsShownForVersion !== currentVersion;

  if (!shouldShowNews) {
    channel.appendLine(`[SKC] News already shown for version ${currentVersion}.`);
    return;
  }

  // Try to find and show the news file
  const resolvedNewsPath = await resolvePath(newsFilePath || "presets/NEWS.md", context);

  if (!resolvedNewsPath) {
    channel.appendLine(`[SKC] News file not found at '${newsFilePath || "presets/NEWS.md"}'; skipping news notification.`);
    return;
  }

  try {
    // Read the news file to check if it has content
    const newsContent = await fs.readFile(resolvedNewsPath, "utf8");

    if (!newsContent.trim()) {
      channel.appendLine(`[SKC] News file is empty; skipping notification.`);
      return;
    }

    channel.appendLine(`[SKC] Showing news from ${resolvedNewsPath}`);
    const newsUri = Uri.file(resolvedNewsPath);

    // Always open the markdown preview automatically
    await commands.executeCommand("markdown.showPreview", newsUri);
    channel.appendLine(`[SKC] Auto-opened news file in preview mode.`);

    // Also show a notification alongside the preview
    void window.showInformationMessage(
      `📰 SKC Workstation Tools ${currentVersion ? `v${currentVersion}` : ""} - What's New!`,
      "Dismiss"
    );

    // Mark news as shown for this version
    if (currentVersion) {
      await context.globalState.update(STATE_NEWS_SHOWN_KEY, currentVersion);
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    channel.appendLine(`[SKC] Failed to show news: ${message}`);
  }
}
