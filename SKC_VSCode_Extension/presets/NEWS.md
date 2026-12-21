# 📰 SKC Workstation Tools - What's New

## Version 3.5.1 - Latest Release

Translation Jobs now refresh immediately when a background Azure translation starts or changes. French and German translations appear as separate jobs, can be tracked in parallel, and can be cancelled independently.

## Version 3.4.1

**SKC: Apply Presets** no longer writes Object ID Ninja settings. Behind the scenes, the extension's build tooling was updated.

## Version 3.4.0

### SKC themes in the Agents window

The extension now runs in the VS Code **Agents** window, so **SKC Dark** and the other SKC themes, skills and tools work there as well. If you added `extensions.supportAgentsWindow` for this extension by hand, you can remove it.

### GitHub Copilot CLI configuration

**SKC: Configure GitHub Copilot CLI** gives terminal Copilot CLI sessions the same MCP servers, agents, skills and safety instructions. **SKC: Apply Presets** does this too.

### Removed: @harold

The `@harold` chat participant is gone. Ask Business Central questions in regular Copilot Chat; the Microsoft Learn MCP server and the BC agents and skills cover the same lookups.

## Version 3.3.1

### Copilot CLI worktrees and branches

**SKC: Apply Presets** enables Copilot CLI sessions, the **Workspace / Worktree** isolation selector, and experimental branch support. Start a new **Copilot CLI** session in Chat, choose the target repository or folder, and select **Worktree** isolation to work on a separate branch without changing your main working folder. These controls are not part of regular local Agent chat. Older builds skip settings they do not recognize.

## Version 3.3.0

### Private MCP servers

**SKC: Apply Presets** can now also add MCP servers from a private GitHub file (setting `skc.privateMcpOverlay`), read with your GitHub sign-in. If you don't have access to that file, nothing extra is added. If you're asked to authorize single sign-on for the organization, click **Authorize** and run **SKC: Apply Presets** again.

### Removed: SKC: Configure MCP Auth

The GitHub token this command stored was not used by any MCP server, so the command is gone and the stored token is deleted from VS Code secret storage.

### Official Business Central MCP server

The old `bc-mcp-proxy` server is replaced by Microsoft's hosted Business Central MCP server (`businesscentral`). It signs in with your Microsoft account and asks for tenant, environment and company when it starts. Apply Presets removes the old proxy entry automatically.

## Version 3.2.0

### One profile instead of three

**SKC: Create or Update Workstation Profiles** is gone. **SKC: Apply Presets** now installs everything — the combined AL, Web/Python, and Power Platform/BI extension set, AL settings, MCP servers, Copilot skills, and Copilot agents — into your current (default) profile in one run.

This also fixes a gap: the three named profiles only ever received extensions, never the MCP servers (Microsoft Learn Docs, Context7, bc-intelligence, etc.) or settings from Apply Presets, because those were written to whichever profile was active when you ran that command — usually Default. With one profile, everything you install matches everything you configure.

If you already created `SKC AL`, `SKC Web/Python`, or `SKC Power Platform/BI`, they still exist as VS Code profiles but are no longer managed by this extension. Switch back to Default and run **SKC: Apply Presets** there to get the full combined setup.

## Version 3.1.0

### Isolated workstation profiles

Run **SKC: Create or Update Workstation Profiles** to create three focused VS Code profiles:

- **SKC AL** — Microsoft AL and essential AL helpers.
- **SKC Web/Python** — TypeScript, ESLint, Prettier, Python, Pylance, and Azure web tooling.
- **SKC Power Platform/BI** — standalone Dataverse, PCF, Copilot Studio, Power BI, and TMDL tooling.

The extension no longer ships a manifest extension pack or auto-installs every tool on activation. Power Platform Tools, CodeQL, and SARIF are intentionally excluded.

### 🏷️ New name: SKC Workstation Tools

The extension stopped being AL-only a long time ago, so the name now says what it is: modern workstation tooling for SKC employees and contractors, covering Business Central, Power Platform, Azure, and the Office documents that come out of that work.

Nothing to reinstall — the Marketplace identity is unchanged and this is an in-place update.

### Power Platform and BI tooling

The Power Platform/BI profile installs the standalone tools SKC uses:

- **Dataverse development** — Dataverse DevTools.
- **PCF code components** — PCF Builder.
- **Power Apps code apps** — TypeScript, ESLint and Prettier. Node.js LTS and Git still have to be on the machine.

Plus **Power BI** as code (TMDL, Power BI Modeling MCP Server, Power BI Studio) and **Copilot Studio** agent editing.

A `dataverse` MCP server is no longer registered. Its placeholder URL was not a valid URL, and VS Code rejects the whole MCP server list when one URL fails to parse — which left chat hanging in the affected profile. Add the server to your own `mcp.json` with the real environment URL, and have an admin allow **Microsoft GitHub Copilot** as an MCP client for that environment — the endpoint refuses the connection otherwise.

VS Code now also activates the extension in Power Platform workspaces (`*.cdsproj`, `*.pcfproj`, `power.config.json`, `powerpages.config.json`, `*.tmdl`), not just where an `app.json` is present.

---

## Version 2.5.1

### ✅ Official Microsoft BCQuality integration

SKC Workstation Tools bundles the official Microsoft **BCQuality** review plugin for Business Central AL quality checks.

- `bc-reviewer` uses the Entry → READ → DO workflow for `pr-diff` and `file-path` reviews.
- The complete offline snapshot includes the official knowledge index, Microsoft/community/custom knowledge layers, tools, and strict JSON findings.
- Run **SKC: Update BCQuality Snapshot** to refresh the bundled snapshot. Live upstream refresh is opt-in during preset application through `skc.bcQualityUpdateOnApply` and falls back safely to the last valid snapshot.

### 🧠 Synchronized Copilot skills and agents

- Build and package flows synchronize the current global Copilot skill and agent bundles.
- The dashboard specialist and updated Business Central skills are included while `algo-settings.agent.md` remains intentionally excluded.
- The organization release keeps the **SKC Dark** theme and the `@harold` Copilot Chat experience.

---

## Version 2.5.0 - Latest Release

### SKC Dark theme

SKC AL Tools now ships **SKC Dark**, a VS Code color theme taken from the [skc.lu](https://www.skc.lu) dark palette: night navy editor, violet chrome, cyan cursor and links.

- Pick it from **File → Preferences → Theme → Color Theme → SKC Dark**
- **SKC: Apply Presets** sets it as the default dark theme

### @harold in Copilot Chat

Type `@harold how do I post a sales invoice?` in Copilot Chat. No Agent picker and no skill names. Slash commands: `/docs`, `/object`, `/how`. `@harold` looks up Microsoft Learn when you ask.

---

## Version 2.4.2

### Renamed to SKC AL Tools

Marketplace display name is now **SKC AL Tools** (identity stays `SKConsultingSA.skc-vs-tools`). Short description: AL tools for Business Central with Copilot AI agents, workspace presets, recommended extensions, and XLF translation. Categories are Extension Packs, Programming Languages, AI, and Chat. The listing is public.

---

## Version 2.4.1

### BusinessCentral.LinterCop removed

LinterCop is deprecated (last AL Language support: March 2026; expected to stop working with AL Language v18 around October 2026). SKC AL Tools no longer installs it or enables `BusinessCentral.LinterCop.dll`.

Microsoft **CodeCop** and **UICop** remain the default analyzers. AppSourceCop / PerTenantExtensionCop stay per-project. ALCops (alcops.dev) is the community successor if a team wants extra rules later; it is not bundled.

Re-run **SKC: Apply Presets** to drop LinterCop from user settings. Uninstall `stefanmaron.businesscentral-lintercop` if it is still installed. Existing repo `.vscode/settings.json` files that still list the DLL need a one-line cleanup.

---

## Version 2.3.0

### ⏱ Billable Effort Summary in Orchestration

The `bc-orchestration` agent now produces a **Billable Effort Summary** at the end of every session — regardless of whether it was a full pipeline or a single-phase task.

#### What it does

- Estimates the equivalent hours a human BC developer would have spent on each phase completed (Research, Architecture, Logic, UI, Tests, Review, CAL Migration, Translation)
- Compares **Junior Dev** vs **Senior Dev** benchmarks side by side
- Outputs a ready-to-use billing reference table at the end of every orchestration run

#### Why it matters

When using AI-assisted development, the actual elapsed time is a fraction of the equivalent manual effort. This feature gives consultants a **defensible billing reference** based on standard BC development benchmarks — not the AI's wall-clock time.

---

### 🎛️ New: BC Control Addin Agent & Skill

A dedicated **`bc-control-addin`** subagent and skill have been added for building HTML/CSS/JS control addins with ERP-style visuals.

#### What's included

- **`bc-control-addin.agent.md`** — new specialist subagent for building AL control addins (HTML, CSS, JS) with ERP-style visual components
- **`skills/bc-control-addin/SKILL.md`** — skill with patterns, best practices, and templates for control addin development
- **`skills/bc-orchestration/SKILL.md`** — updated to include the control addin agent in the orchestration skill reference
- All other agents updated with clarified requirements and improved context for control addin-related tasks
- `bc-orchestration` now routes "create a control addin" / "build a visual component" requests to `bc-control-addin` automatically, with `bc-al-logic` handling the AL wrapper

---

## Version 2.1.0

### 🎯 VS Code-Only Focus — Cursor Support Removed

This release removes all Cursor IDE support. SKC Tools now targets **VS Code / GitHub Copilot exclusively**, simplifying the codebase and configuration.

#### What Changed

- **Skills** now always install to `~/.copilot/skills/`
- **Agents** now always install to `~/.copilot/agents/` (`.agent.md` format kept as-is)
- **mcp.servers** preset is always written in VS Code object format
- Removed `skc.writeCursorMcpFile` setting — only `skc.writeVSCodeMcpFile` remains
- Removed `cursor-global` special path value from `skc.mcpFilePath`
- Command palette entries renamed: **SKC: Install Copilot Skills / Agents**
- Preset `settings.json` no longer applies Cursor-specific settings (`cursor.privacy.mode`, `cursor.telemetry`, `cursor.aiProxy`)

#### News Page Auto-Open

- The What's New page now **always opens automatically** as a Markdown preview on each new version
- A notification button is also shown alongside the preview

---

## Version 2.0.0

### 🚀 NEW: BC CAL-to-AL Converter & Upgrade Automation

#### Complete NAV 2017 to BC 2027 Upgrade Pipeline

This major release adds the **bc-cal-converter** subagent and complete PowerShell automation for upgrading from NAV 2017 to BC 2027.

#### bc-cal-converter Subagent (NEW)

- **Intelligent CAL-to-AL conversion** with dual-mode strategy
- **Smart Detection** – Automatically creates table/page extensions for standard BC objects (ID < 50000) with custom fields
- **Bulk Conversion** – Fast conversion of fully custom objects (ID >= 50000) using Microsoft Txt2Al.exe
- **BC Knowledge Integration** – Consults logan-legacy, sam-coder, and alex-architect specialists for upgrade guidance
- **50% Time Savings** – Dual-mode approach cuts conversion time in half while maintaining quality

#### Dual-Mode Conversion Strategy

- **Mode 1 (Smart Detection)** – For standard BC objects with customizations
  - Parses DELTA files from NAV Model Tools comparison
  - Extracts ONLY custom fields (50000..99999) and custom code
  - Creates proper tableextension/pageextension objects
  - Consults BC Knowledge specialists for upgrade patterns
  - Quality: ⭐⭐⭐⭐⭐ | Time: ~2 min per object

- **Mode 2 (Bulk Conversion)** – For fully custom objects
  - Uses Microsoft Txt2Al.exe for fast bulk conversion
  - Converts 50 objects in ~5 seconds
  - Then reviewed by bc-reviewer subagent
  - Quality: ⭐⭐⭐ → ⭐⭐⭐⭐ (after review) | Time: ~5 sec + review

#### PowerShell Automation Scripts

- **upgrade-nav2017-to-bc2027.ps1** – Master orchestrator for complete pipeline
- **phase1-nav-export-delta.ps1** – NAV 2017 export and delta generation
- **phase2-cal-to-al-conversion.ps1** – Dual-mode CAL to AL conversion
- **phase3-compile-review.ps1** – Compilation and quality review
- **check-upgrade-status.ps1** – Real-time progress tracking
- **Complete Documentation** – README-UPGRADE-SCRIPTS.md with full usage guide

#### BC Knowledge Specialists Integration

- **logan-legacy** – Migration patterns and NAV to BC upgrade guidance
- **sam-coder** – Modern AL patterns and code modernization
- **alex-architect** – Extension design and restructuring
- **eva-errors** – Error handling patterns
- **roger-reviewer** – Code quality review
- **seth-security** – Security validation
- **morgan-market** – AppSource compliance

#### Key Features

- **50% Faster** – Dual-mode approach cuts conversion time in half
- **High Quality** – BC specialist consultation ensures best practices
- **Automatic Mode Selection** – Intelligently routes objects based on ID range
- **Manual Review Flags** – Identifies .NET interop, SQL, BLOB, and other patterns requiring attention
- **Comprehensive Reports** – Detailed conversion reports with statistics and next steps
- **Integration with GitHub** – References [taher-el-mehdi/cal-to-al](https://github.com/taher-el-mehdi/cal-to-al) for Txt2Al.exe

#### Updated BC Orchestration Skill

- **8 Subagents** – Added bc-cal-converter to existing 7 subagents
- **Phase 0: Migration** – New phase before Research & Design for CAL-to-AL conversion
- **Orchestrator Rule** – Automatically activates on .txt, .DELTA, .al, and app.json files
- **Specialists Reference** – Complete mapping of subagents to BC Knowledge specialists
- **Setup Scripts** – Automated deployment and uninstall scripts

#### Usage Example

```powershell
# 1. Configure upgrade settings
.\upgrade-nav2017-to-bc2027.ps1  # Creates config template

# 2. Run complete pipeline
.\upgrade-nav2017-to-bc2027.ps1 -ConfigFile "upgrade-config.json"

# 3. In Cursor, trigger bc-cal-converter
"Convert the CAL files in Mode1_StandardObjects to AL extensions"

# 4. Check progress
.\check-upgrade-status.ps1
```

#### Performance Example

**50 objects (15 standard + 35 custom)**

- Traditional approach: ~50 minutes
- Dual-mode approach: ~25 minutes
- **Time savings: 50% faster with same quality**

---

## Version 1.8.0

### 🤖 BC Orchestration Skill - Subagents

This version introduced the BC orchestration framework with 7 specialist subagents (bc-cal-converter was added in v2.0.0).

#### 7 BC Subagents

- **bc-researcher** – Gathers documentation, APIs, events from Microsoft Learn, GitHub, BC Knowledge
- **bc-architect** – Designs AL extension structure, object lists, events, APIs
- **bc-al-logic** – Implements tables, codeunits, enums, interfaces, integration code
- **bc-al-ui** – Implements pages, reports, role centers, layouts
- **bc-tester** – Creates test codeunits and validates implementations
- **bc-reviewer** – Reviews quality, security, best practices, AppSource readiness
- **bc-translator** – Manages multilanguage translation workflow

#### BC Knowledge MCP Integration

- Access to 15+ BC specialists (alex-architect, sam-coder, logan-legacy, etc.)
- Workflow tools for structured multi-phase development
- AL code analysis and validation

---

## Version 1.7.0

### 🤖 NEW: Translation LLM Tools

- **#translateXlf** – Let the AI translate an XLF file to a target language. Provide the source file path and locale (e.g. `fr-FR`); the model can invoke the tool and get a summary (translated count, sync info).
- **#listTranslations** – Let the AI list all XLF files and translation progress (units translated per language). Use in chat when you ask about translation status.
- Requires **skc.azureFunctionUrl** for translate; list works without it. Available when the editor supports the Language Model Tools API (VS Code 1.108+ / Cursor).

### 🧠 Cursor Skills Auto-Install

- **All Anthropic Curated Skills + SKC BC Word Layout** are bundled with the extension
- **Auto-install on update** when presets are applied (default on)
- **Manual install**: `SKC: Install Cursor Skills` · **Setting**: `skc.installSkillsOnApplyPresets`
- Skills install to `~/.cursor/skills/` (Cursor) or `~/.copilot/skills/` (VS Code)
- Agents (subagents) install to `~/.cursor/agents/` (Cursor) or `~/.copilot/agents/` (VS Code); in VS Code, `chat.agentFilesLocations` is configured automatically

---

## Version 1.5.0

Welcome to **SKC AL Tools**! Your all-in-one extension for streamlined Business Central AL development.

---

## ✨ What's New in This Version

### 🔄 NEW: Full XLF Sync (Same as GitHub Flow!)

- **Automatic Sync** - Adding new units and removing obsolete ones now works exactly like the GitHub webhook
- **Schema Sync** - When you translate, the extension compares source `.g.xlf` with your target file
- **Add Missing Units** - New trans-units from source are automatically added to target
- **Remove Obsolete Units** - Trans-units deleted from source are removed from target
- **Sync Summary** - See exactly what changed: `Translated: 15 | Synced: +3 added, -1 removed`

### 🌍 XLF Translation Tools

- **Translations Sidebar** - SKC Tools panel in the activity bar to manage your `.g.xlf` files
- **Translation Statistics** - See progress at a glance: `MyFile.g.xlf (45/120)` with color-coded status
- **Azure AI Translation** - Translate files using Azure OpenAI with one click
- **app.json Integration** - Target languages are automatically read from your `app.json` file
- **Quick Setup** - Run "SKC: Configure Translation URL" to connect to your Azure Translation Function

### 🚀 Core Features

- **Automatic Preset Application** - All settings, extensions, and MCP servers are automatically configured on startup
- **Smart News System** - Stay informed with automatic news notifications on every VS Code launch
- **MCP Server Integration** - Seamless integration with GitHub and Context7 MCP servers for enhanced development capabilities
- **Secure Credential Management** - GitHub tokens and API keys are stored securely using VS Code's secret storage

### 🎯 Developer Experience

- **Zero Configuration Required** - Works out of the box with sensible defaults
- **Settings Verification** - Automatic verification ensures all settings are applied correctly

### 📦 Extension Pack

Includes essential AL development extensions:

- Microsoft AL Language
- AL Workspace Toolkit
- Error Lens
- GitHub Pull Requests
- AL Toolbox
- And many more...

---

## 🔧 Configuration

### Commands

- **SKC: Apply Presets** - Manually apply all presets
- **SKC: Configure MCP Auth** - Set up GitHub and Context7 credentials
- **SKC: Configure Translation URL** - Set up Azure Translation Function endpoint
- **SKC: Install Cursor Skills** - Install BC orchestration and other skills
- **Translate File** - Translate selected XLF file (from sidebar)
- **Refresh Translations** - Refresh the translations list

### BC Orchestration Commands (in Cursor)

- **"Convert CAL to AL"** - Triggers bc-cal-converter subagent
- **"Migrate from NAV"** - Starts migration orchestration
- **"Run bc-reviewer"** - Quality and security review
- **"Run bc-tester"** - Create test coverage
- **"Ask logan-legacy about..."** - Consult upgrade specialist

### 🔐 Setting Up MCP Authentication

#### GitHub MCP Token

1. **Generate a GitHub Token**:
   - Visit [GitHub Personal Access Tokens](https://github.com/settings/tokens)
   - Click "Generate new token" → "Generate new token (classic)"
   - Give it a descriptive name (e.g., "SKC AL Tools MCP")
   - Select required scopes:
     - `repo` (Full control of private repositories)
     - `read:org` (Read org and team membership)
     - `user` (Read user profile data)
   - Click "Generate token" and **copy the token immediately**

2. **Configure in SKC AL Tools**:
   - Open Command Palette (`Ctrl+Shift+P` or `Cmd+Shift+P`)
   - Run: `SKC: Configure MCP Auth`
   - Paste your GitHub token when prompted
   - Token is stored securely in VS Code's secret storage

#### Context7 API Key

1. **Get Your Context7 API Key**:
   - Visit [Context7 Dashboard](https://context7.com/dashboard)
   - Sign in to your account
   - Navigate to API Settings or API Keys section
   - Copy your API key

2. **Configure in SKC AL Tools**:
   - Open Command Palette (`Ctrl+Shift+P` or `Cmd+Shift+P`)
   - Run: `SKC: Configure MCP Auth`
   - Enter your Context7 API key when prompted
   - Key is stored securely in VS Code's secret storage

> 💡 **Note**: You only need to configure these once. The extension will automatically inject them into your MCP server configurations on startup.

---

## 🆘 Support & Resources

- **Website**: [skc.lu](https://www.skc.lu)
- **GitHub**: [SK-Consulting-S-A/skc-bc-internal-tools](https://github.com/SK-Consulting-S-A/skc-bc-internal-tools)
- **Issues**: Report bugs or request features on GitHub

---

**Thank you for using SKC AL Tools!** 🎉  
_Making Business Central development easier, one preset at a time._
