# SKC Workstation Tools

SKC workstation setup for Business Central AL, Web/Python, and Power Platform, from [SK Consulting S.A.](https://www.skc.lu). It adds Copilot agents, native chat forking, MCP presets, XLF translation, document skills, and four productivity themes.

Install from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=SKConsultingSA.skc-vs-tools) (`ext install SKConsultingSA.skc-vs-tools`). Source: [skc-bc-vscode-tools](https://github.com/SK-Consulting-S-A/skc-bc-vscode-tools).

## What you get

- **Fork Copilot Chat** — focus any earlier request or response, then run **SKC: Fork Copilot Chat at Focused Message** to continue in a separate native chat session.
- **Business Central MCP provider** — exposes Microsoft's hosted Business Central MCP tools to Agent mode for the fixed `skc.lu` tenant. VS Code prompts for the environment, company, optional MCP configuration, and Microsoft sign-in; VS Code owns the OAuth/PKCE flow, so passwords and access tokens never enter extension inputs or source control.
- **Copilot AI for AL** — BC subagents (research, architecture, logic, UI, review, tests, translation, CAL conversion, control add-ins) and skills (`bc-orchestration`, `bc-object-id-reservation`, `bc-agent-sdk`, `bc-migration`, `bc-word-layout`, `bc-control-addin`, `mermaid-to-word`).
- **One workstation profile** — AL, Web/Python, and Power Platform/BI tooling, settings, MCP servers, skills, and agents all apply together to your default profile.
- **Office and document work** — `docx`, `pptx` and `xlsx` skills plus `mermaid-to-word`, `applying-brand-guidelines` and `frontend-slides` for reports, decks and workbooks.
- **BCQuality reviews** — the official Microsoft BCQuality plugin snapshot is bundled offline and used additively by the reviewer/orchestrator. Live refresh is explicit or opt-in.
- **Workspace presets** — AL settings, CodeCop and UICop, and MCP servers applied explicitly with **SKC: Apply Presets**.
- **GitHub Copilot CLI** — the same MCP presets, agents, skills, and safety instructions available in terminal sessions.
- **Four AL-tuned themes** — one family, four working situations, all structurally identical so switching never moves meaning:
  - **SKC Dark** — the daily driver, from the [skc.lu](https://www.skc.lu) dark design system (applied with presets).
  - **SKC Light** — daylight and bright-office work, from the skc.lu website palette.
  - **SKC Presentation** — high contrast for demos, workshops and screen sharing: loud cursor, bordered find matches and selections that survive a projector or video compression.
  - **SKC Beach** — warm and low blue light, for long or late sessions.

  Every variant colors what AL work actually touches: analyzer diagnostics (CodeCop, UICop, AppSourceCop) and Error Lens, diff **and merge-conflict** surfaces for delta and upgrade work, six-level bracket pairs for deep `begin`/`end` nesting, the parameter-name and return-type inlay hints the presets switch on, sticky scroll for long codeunits, and Test Explorer states for BC test codeunits.
- **XLF translation** — sidebar to preview and translate `.g.xlf` files with Azure AI.

## What's included

- `presets/settings.json` — user settings applied to User scope, plus the `extensions` list installed by **SKC: Apply Presets** (AL, Web/Python, and Power Platform/BI tooling combined)
- `presets/mcp.json` — MCP servers written to `mcp.servers` (secrets come from VS Code secret storage)
- `themes/*.json` — the four SKC color themes. These are **generated**: edit the palettes in `scripts/build-themes.js` and run `npm run build:themes`, then commit the result. Hand-editing a single theme file makes the variants drift apart.
- `skills/` — Copilot skill bundles (SKC BC skills plus the Anthropic curated set)
- `skills/bcquality/` — official BCQuality plugin snapshot, knowledge index, layers, bridge, and tools
- `agents/` — BC Copilot subagents
- `instructions/` — user-level Copilot instruction files applied to every chat
- **Translations** view — `.g.xlf` files and Azure AI translation

## How to use

### Agents window

The extension declares support for the VS Code **Agents** window, so the SKC themes, skills and language-model tools are available there too. Without this, the Agents window disables extensions that contain code, and a `workbench.colorTheme` such as `SKC Dark` falls back to the default theme. Workspace-only features (translation sidebar, AL presets) stay idle there because the Agents window does not open an AL project.

### Fork a Copilot Chat

1. In Copilot Chat, click the request or response where the new branch should end.
2. Open the Command Palette and run **SKC: Fork Copilot Chat at Focused Message**.
3. Continue in the new chat. The original conversation remains unchanged.

This command uses VS Code's native session fork when the installed VS Code version provides it. Older versions show an update message instead of copying chat data through an unsupported storage API.

### Business Central MCP

1. Open Copilot Chat in Agent mode and enable the **SKC Business Central MCP (skc.lu)** server under **Configure tools**.
2. When VS Code starts the server, enter the Business Central environment, company, and optional MCP configuration. The tenant is fixed to `skc.lu`.
3. Complete the Microsoft sign-in displayed by VS Code. Authentication uses the standard MCP OAuth/PKCE flow owned by VS Code; this extension never receives, logs, or stores your password or access token.

The provider exposes the selected Business Central MCP configuration's tools directly to the language model. Non-ASCII company and configuration names are encoded using the Business Central MCP header format. `SKC: Apply Presets` keeps the static `businesscentral` entry for standalone Copilot CLI, but removes it from VS Code when the native provider is available to avoid duplicate tool sets.

### Presets, extensions, and AI

1. Install **SKC Workstation Tools** from the Marketplace.
2. Run **SKC: Apply Presets** to install the combined AL, Web/Python, and Power Platform/BI extensions, AL settings, and MCP configuration into your current (default) profile.
3. Copilot skills and agents install with presets. You can also run **SKC: Install Copilot Skills** and **SKC: Install Copilot Agents**.

Skills land in `~/.copilot/skills/`. Agents land in `~/.copilot/agents/`. Instruction files land in the active profile's `prompts/` folder, where VS Code picks them up for every chat.

`skc-context-hygiene.instructions.md` tells agents to treat image files as opaque binaries and to open one only when you pointed at that specific image. Attaching a folder or an application root otherwise pulls images buried in the tree into the model's context as though you had shared them. VS Code has no setting that filters images out of context, so this has to be a rule the agent follows.

### GitHub Copilot CLI

1. [Install GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli) separately and sign in with `copilot login`. This is the `copilot` command, not the retired `gh copilot` extension.
2. Run **SKC: Configure GitHub Copilot CLI** in VS Code to install the existing MCP preset, agents, skills, and safety instructions without installing Marketplace extensions or changing editor presets. **SKC: Apply Presets** also configures CLI support by default (`skc.writeCopilotCliMcpFile`).
3. Restart existing CLI sessions, run `copilot` from your project folder, and use `/mcp` to check the servers. Use `/agent` to select an installed agent and `/skills` to inspect skills.

CLI configuration is written to `~/.copilot/mcp-config.json` with a `mcpServers` object, independent of VS Code's `mcp.json`. Agents, skills, and instructions use `agents/`, `skills/`, and `instructions/` under the same directory. If you set `COPILOT_HOME`, start VS Code with that environment variable too so setup targets your CLI directory.

The preset remains the source of truth: Playwright, Microsoft Learn Docs, BC intelligence, Microsoft's hosted Business Central server, Pandoc, and MarkItDown use the same versions and endpoints. Accessible private MCP overlay entries are included locally, never copied into the repository. Existing CLI servers, tool restrictions, and other configuration fields are preserved; delete an entry before running setup again if you want to restore its preset definition. Invalid existing JSON is left untouched. Updates are locked across SKC setup commands and replaced atomically; symlink targets are preserved. Config files are owner-readable/writable on Unix. After an interrupted setup, remove `mcp-config.json.skc-lock` only if no SKC setup is running, then retry. Configuration does not grant tool permissions: keep CLI approval prompts enabled.

VS Code `${input:name}` and `${env:NAME}` references in environment values and HTTP headers become CLI `${name}` and `${NAME}` environment-variable references. Values are never read from VS Code secret storage or embedded by setup. For Business Central, set the following in the terminal **before** starting `copilot` (PowerShell example):

```powershell
$env:bcTenantId = "<your-tenant-guid>"
$env:bcEnvironmentName = "<your-sandbox-name>"
$env:bcCompany = "Contoso"
copilot
```

Business Central still uses Microsoft Entra OAuth; environment variables supply routing headers, not authentication. Approve the server's sign-in when prompted. `ConfigurationName` stays empty for the preset's read-only default. Non-ASCII company names still require the encoding described in the MCP preset. Other custom input references need their corresponding environment variables. Unsupported editor variables such as `${workspaceFolder}` or `${command:...}`, and substitution outside environment/header values (for example, command arguments), cause that server to be skipped with a message in **Output → SKC Workstation Tools**; add a CLI-specific entry yourself.

| Available in standalone Copilot CLI | Requires VS Code |
|---|---|
| MCP server tools, bundled agents and skills, safety instructions | Marketplace extensions, themes, translation sidebar, chat forking |

#### Use the extension tools from CLI

For the existing SKC XLF translation tools and AL Workspace Toolkit inspect/rename/reorganize tools:

1. Open the target project in a **trusted** VS Code workspace with the relevant extensions active.
2. Run **SKC: Start Copilot CLI Tool Bridge**, then restart `copilot` and inspect `/mcp show skc-vscode-tools`.
3. Keep that VS Code window open. Tool inputs are validated and confirmation prompts remain in VS Code, including confirmations for file changes and Azure translation.
4. Run **SKC: Stop Copilot CLI Tool Bridge** when finished; it stops the listener and removes its configuration entry.

The opt-in bridge uses the existing MCP SDK, binds only to `127.0.0.1` on an available port, and requires a new random credential on each start. It exposes only registered tools declared by these two SKC extensions, rejects browser origins/unexpected hosts, and forwards cancellation. The credential is stored only in your local owner-readable/writable CLI config, never logged. Its eleven-minute tool-call budget accommodates the translation service's ten-minute timeout. Starting the bridge replaces only the reserved `skc-vscode-tools` entry; other CLI servers are unchanged. The listener stops when the extension is disposed. After reopening VS Code, start it again to replace any stale entry.

Standalone CLI does not load VS Code extensions. `/ide` shares editor context and diagnostics; the opt-in bridge separately provides these SKC extension tools. Azure translation still uses the connected workspace's `skc.azureFunctionUrl`, and tools act on that window's workspace, not automatically on another CLI worktree. Other Marketplace extensions are not exported through this bridge.

## Workstation setup

This extension does not declare an `extensionPack` or `extensionDependencies` in its manifest, so the Marketplace page does not auto-list installs. Instead, **SKC: Apply Presets** installs the following Marketplace extensions into your current (default) profile, from the `extensions` list in [`presets/settings.json`](presets/settings.json):

| Area | Extensions installed (Marketplace IDs) |
|---|---|
| Shared | `usernamehw.errorlens`, `GitHub.vscode-pull-request-github`, `ms-vscode.PowerShell`, `vscode-icons-team.vscode-icons` |
| AL | `ms-dynamics-smb.al` (Microsoft AL), `SKConsultingSA.skc-al-workspace` (AL Workspace Toolkit, replaces `waldo.crs-al-language-extension`), `rasmus.al-var-helper`, `redhat.vscode-xml` |
| Web/Python | `ms-vscode.vscode-typescript-next`, `dbaeumer.vscode-eslint`, `esbenp.prettier-vscode`, `ms-python.python`, `ms-python.vscode-pylance`, `ms-python.debugpy`, `ms-python.vscode-python-envs`, `ms-azuretools.vscode-azurefunctions`, `ms-azuretools.vscode-azureappservice`, `ms-azuretools.vscode-azureresourcegroups` |
| Power Platform/BI | `ms-copilotstudio.vscode-copilotstudio`, `danish-naglekar.dataverse-devtools`, `danish-naglekar.pcf-builder`, `analysis-services.tmdl`, `analysis-services.powerbi-modeling-mcp`, `GerhardBrueckl.powerbi-vscode` |

All of the above install together in one run of **SKC: Apply Presets**, along with the AL settings, MCP servers (including the Microsoft Learn Docs MCP server), Copilot skills, and Copilot agents — all applied to whichever profile is active, normally your default profile.

The Power Platform Tools extension pack is intentionally excluded because it installs CodeQL and SARIF. Install the Power Apps CLI (`pac`) separately only on workstations that manage solutions or Power Pages.

Code apps additionally need Node.js LTS and Git on the machine; the extension does not install those.

The preset does not register a Dataverse MCP server. To add one, put an entry in your own `mcp.json` with the real environment URL — `https://yourorg.crm4.dynamics.com/api/mcp`. Never leave a `<PLACEHOLDER>` in a `url`: VS Code validates every URL before it answers an MCP discovery request, so a single unparseable URL fails the whole list and hangs chat in that profile. The server must also be enabled per environment in the Power Platform admin center, with **Microsoft GitHub Copilot** allowed as an MCP client — otherwise the endpoint refuses the connection.

### Translations

1. Click the **SKC Workstation Tools** icon in the activity bar.
2. Run **SKC: Configure Translation URL** and set your Azure Translation Function endpoint.
3. The Translations view lists `.g.xlf` files in a `Translations` folder:
   - `MyFile.g.xlf (45/120)` — 45 of 120 units translated
   - Green = 100% complete, yellow = partial, gray = not started
4. Click play next to a file to translate it.
5. Pick a target language from `app.json` (`supportedLocales` or `features[].languages`).
6. The result is saved as `MyFile.<lang>.xlf` (for example `MyFile.fr-FR.xlf`).

## Settings (`skc.*`)

| Setting | Default | Purpose |
|---|---|---|
| `skipInstalledExtensions` | `true` | Skip extensions that are already installed |
| `presetFilePath` / `mcpFilePath` / `extensionsFilePath` | bundled presets | Override preset files (workspace or extension folder) |
| `installSkillsOnApplyPresets` | `true` | Install Copilot skills when presets apply |
| `writeCopilotCliMcpFile` | `true` | Also configure CLI MCP servers and, when skill installation is enabled, CLI safety instructions |
| `azureFunctionUrl` | empty | Azure Translation Function endpoint |

## Commands

| Command | Description |
|---|---|
| **SKC: Apply Presets** | Apply settings, the combined AL/Web/Python/Power Platform extension set, and MCP servers to the current profile |
| **SKC: Configure GitHub Copilot CLI** | Install MCP presets, agents, skills, and safety instructions for terminal sessions |
| **SKC: Start / Stop Copilot CLI Tool Bridge** | Enable / stop authenticated access to the active SKC extension tools from CLI |
| **SKC: Install Copilot Skills** | Install bundled skills (`~/.copilot/skills/`) |
| **SKC: Install Copilot Agents** | Install BC subagents (`~/.copilot/agents/`) |
| **SKC: Update BCQuality Snapshot** | Refresh the bundled BCQuality snapshot offline or explicitly from official upstream |
| **SKC: Fork Copilot Chat at Focused Message** | Branch the current native Copilot session after the focused request or response |
| **SKC: Configure Translation URL** | Set Azure Translation Function endpoint |
| **Translate File** | Translate the selected XLF file |
| **Refresh Translations** | Refresh the translations list |
| **Create Translation File** / **Add Language** | Create or extend XLF language files |

## Copilot and language-model tools

SKC Workstation Tools contributes Copilot chat skills and language-model tools (`#translateXlf`, `#listTranslations`). These extension features run in VS Code; standalone Copilot CLI uses the shared MCP servers, agents, and skills described above. VS Code may show a confirmation dialog (`Run 'Build AL Project'`). That prompt is a VS Code security feature: use **Always allow** to reduce repeats. It cannot be turned off from this extension.

## Build and publish

```bash
npm install
npm run compile
npx vsce package
```

This is a **public** Marketplace listing. See [PUBLISHING.md](PUBLISHING.md).

BCQuality live downloads are disabled by default. Set `skc.bcQualityUpdateOnApply` to `true` only when an online refresh during preset application is desired; otherwise the bundled snapshot and validated offline fallback are used. Build-time synchronization uses the bundled snapshot by default and never falls back to a plugin in the user's home directory.
