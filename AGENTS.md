# AGENTS.md

This document provides guidelines for AI agents working on the Clawra codebase.

## Project Overview

Clawra is an OpenClaw skill that enables selfie generation using Seedream 4.5 via EvoLink and sends images to messaging channels. The project consists of:
- **bin/cli.js**: Node.js CLI installer for OpenClaw skill setup
- **scripts/clawra-selfie.ts**: TypeScript script for image generation and sending
- **skill/scripts/clawra-selfie.ts**: Copy of the script for distribution
- **skill/SKILL.md**: Skill definition for OpenClaw

## Build Commands

### Development
```bash
# Run TypeScript scripts directly
npx ts-node scripts/clawra-selfie.ts "<prompt>" "<channel>" ["<caption>"] ["<size>"]

# Run TypeScript scripts from skill directory
npx ts-node skill/scripts/clawra-selfie.ts "<prompt>" "<channel>" ["<caption>"] ["<size>"]

# Install dependencies
npm install

# Install globally for CLI use
npm install -g .
```

### Environment Variables Required
- `EVOLINK_API_KEY`: EvoLink API key (required for image generation)
- `OPENCLAW_GATEWAY_URL`: OpenClaw gateway URL (default: http://localhost:18789)
- `OPENCLAW_GATEWAY_TOKEN`: Gateway authentication token (optional)

### Type Checking
```bash
# Check TypeScript types (if tsc is available)
npx tsc --noEmit
```

### Package Publishing
```bash
# Publish to npm
npm publish
```

## Code Style Guidelines

### JavaScript (bin/cli.js)

**File Organization**
- Use CommonJS `require()` syntax for imports
- Place imports at the top of the file after JSDoc header
- Define constants and configuration at module level
- Use uppercase for constants (e.g., `HOME`, `SKILL_NAME`)

**Naming Conventions**
- Functions: camelCase (e.g., `logStep`, `logSuccess`, `checkPrerequisites`)
- Variables: camelCase (e.g., `falKey`, `rl`, `config`)
- Constants: UPPER_SNAKE_CASE (e.g., `OPENCLAW_DIR`, `FAL_URL`)
- Colors object: lowercase keys (e.g., `colors.red`)

**Formatting**
- Indentation: 2 spaces
- Semicolons: Always use
- Line length: No strict limit, but keep functions focused
- String quotes: Double quotes for strings with variables, single quotes for simple strings

**Comments**
- Use JSDoc for file-level documentation
- Include usage examples in header comments
- Add inline comments for complex logic
- Comment sections with descriptive headers (e.g., `// Paths`, `// Colors for terminal output`)

### TypeScript (scripts/clawra-selfie.ts)

**Imports**
- Use ES6 `import`/`export` syntax
- Place standard library imports first, then external libraries
- Group imports by source (stdlib, external, local)

**Types and Interfaces**
- Define TypeScript interfaces for all data structures
- Use descriptive interface names (e.g., `GrokImagineInput`, `OpenClawMessage`)
- Use union types for enums (e.g., `type AspectRatio = "2:1" | "16:9" | ...`)
- Export interfaces and types for module use

**Naming Conventions**
- Interfaces: PascalCase (e.g., `GrokImagineInput`)
- Types: PascalCase (e.g., `AspectRatio`)
- Functions: camelCase (e.g., `generateImage`, `sendViaOpenClaw`)
- Variables: camelCase (e.g., `imageUrl`, `falClient`)

**Functions**
- Use JSDoc comments with @param and @returns tags
- Include usage examples in complex functions
- Mark async functions with `async` keyword
- Return Promise types for async functions

**Error Handling**
- Throw descriptive Error objects with context
- Use try/catch blocks for async operations
- Log errors with `[ERROR]` prefix in CLI scripts
- Exit with code 1 on critical failures

**Logging**
- Use `[INFO]` prefix for informational messages
- Use `[ERROR]` prefix for error messages
- Use `console.error` for errors, `console.log` for info
- Include relevant context in log messages

### Shell Scripts (scripts/clawra-selfie.sh)

**Structure**
- Use `#!/bin/bash` shebang
- Check required environment variables at start
- Use `set -e` for error handling
- Define constants at the top

**Functions**
- Use descriptive function names with underscores (e.g., `check_required_vars`)
- Return 0 for success, non-zero for errors
- Echo progress messages with mode indicators

### General Guidelines

**File Structure**
- Keep files focused on single responsibility
- Limit function length to ~50 lines when possible
- Extract reusable logic into helper functions
- Maintain duplicate scripts in both `scripts/` and `skill/scripts/` directories

**Async Operations**
- Always use `async`/`await` for I/O operations
- Handle promise rejections with try/catch
- Use `process.env` for environment variables with proper defaults

**Security**
- Never log API keys or sensitive tokens
- Validate all user inputs before use
- Sanitize file paths to prevent directory traversal

**Testing**
- Test image generation with various prompts
- Verify OpenClaw messaging across different channels
- Test error handling for missing environment variables
- Validate API responses before processing

**Documentation**
- Update SKILL.md when functionality changes
- Document new environment variables
- Include usage examples in code comments
- Keep README.md in sync with installation steps

## Common Tasks

### Adding New Image Generation Mode
1. Update `type AspectRatio` in TypeScript interfaces
2. Add mode detection logic in `detectMode()` function
3. Update prompt building in `buildPrompt()` function
4. Document in SKILL.md with examples

### Modifying CLI Installer
1. Update steps in `checkPrerequisites()` through `printSummary()`
2. Add new configuration sections in `updateOpenClawConfig()`
3. Update persona template in `templates/soul-injection.md`
4. Test full installation flow

### Publishing Updates
1. Update version in `package.json`
2. Update `SKILL.md` with new features
3. Test both `bin/cli.js` and TypeScript scripts
4. Run `npm publish`
5. Update `README.md` if needed
