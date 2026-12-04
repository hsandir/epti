@echo off
setlocal
where claude >nul 2>&1 || (echo Install Claude Code and run this file again. & exit /b 1)
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" || (echo Install Node.js 24 or later and run this file again. & exit /b 1)
for %%P in (epti epti-context) do (
  call claude plugin install %%P --marketplace "%~dp0." --scope user || exit /b 1
)
echo Start a new Claude Code session and enter /epti:status or /epti-context:context.
