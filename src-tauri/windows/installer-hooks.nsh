; URage NOW NSIS installer hooks (bundle.windows.nsis.installerHooks).
;
; Updating over an older install does not delete files the new version no
; longer ships. Older builds put .env files (with tokens and passwords), the
; messenger bots' modules, the tools catalogue and even user data
; (node_modules\@urage\data) inside runtime-bundle. Before the new files are
; copied:
;   1. close the app and its background programs, which keep files in
;      runtime-bundle open;
;   2. move the user's .env settings into the app data folder, where the
;      runtime reads them now, without overwriting anything already there;
;   3. remove the old runtime-bundle so nothing stale survives the update.
;      It is renamed first: Windows refuses that while a program still uses a
;      file in it, so a blocked update stops with the old app complete.

; Tauri's app data folder: %APPDATA%\<identifier> for the current user.
; scripts/check-installer-update.ts points it at a test folder.
!ifndef URAGE_APP_DATA
  !define URAGE_APP_DATA "$APPDATA\com.uragestudio.dashboard"
!endif

Var UrageAppData
Var UrageOldRuntime

; Tauri closes only the app window's program, and only after the preinstall
; hook. The dashboard runtime outlives it. Close the runtime and the broker of
; this install folder; copies elsewhere, and servers the dashboard started
; (ComfyUI, Basalt), keep running.
!macro URAGE_CLOSE_APP
  !insertmacro CheckIfAppIsRunning "${MAINBINARYNAME}.exe" "${PRODUCTNAME}"
  System::Call 'kernel32::SetEnvironmentVariable(t "URAGE_INSTALL_DIR", t "$INSTDIR")'
  nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "$$found = @(Get-CimInstance Win32_Process | Where-Object { @('urage-dashboard-runtime.exe', 'urage-native-application-broker.exe') -contains $$_.Name -and $$_.ExecutablePath -and (Split-Path $$_.ExecutablePath) -eq $$env:URAGE_INSTALL_DIR }); if ($$found) { Stop-Process -Id $$found.ProcessId -Force -ErrorAction SilentlyContinue; Wait-Process -Id $$found.ProcessId -Timeout 10 -ErrorAction SilentlyContinue }"`
  Pop $R0
!macroend

!macro URAGE_MOVE_ENV_FILE SOURCE TARGET_DIR TARGET_NAME
  IfFileExists "${SOURCE}" 0 +5
    CreateDirectory "${TARGET_DIR}"
    IfFileExists "${TARGET_DIR}\${TARGET_NAME}" +2 0
      CopyFiles /SILENT "${SOURCE}" "${TARGET_DIR}\${TARGET_NAME}"
    Delete "${SOURCE}"
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro URAGE_CLOSE_APP

  SetShellVarContext current
  StrCpy $UrageAppData "${URAGE_APP_DATA}"
  StrCpy $UrageOldRuntime "$INSTDIR\runtime-bundle"

  IfFileExists "$UrageOldRuntime\*.*" 0 urage_hooks_done
    ; Dashboard settings: read flat from the app data folder (appConfig.ts).
    !insertmacro URAGE_MOVE_ENV_FILE "$UrageOldRuntime\bots\discord-bot\.env.public" "$UrageAppData" ".env.public"
    !insertmacro URAGE_MOVE_ENV_FILE "$UrageOldRuntime\bots\discord-bot\.env.public.local" "$UrageAppData" ".env.public.local"
    !insertmacro URAGE_MOVE_ENV_FILE "$UrageOldRuntime\bots\discord-bot\.env.main.local" "$UrageAppData" ".env.main.local"
    !insertmacro URAGE_MOVE_ENV_FILE "$UrageOldRuntime\.env.public" "$UrageAppData" ".env.public"
    !insertmacro URAGE_MOVE_ENV_FILE "$UrageOldRuntime\.env.public.local" "$UrageAppData" ".env.public.local"
    !insertmacro URAGE_MOVE_ENV_FILE "$UrageOldRuntime\.env.main.local" "$UrageAppData" ".env.main.local"
    ; Messenger bots now run from app data (messengerBotDependencies.ts).
    !insertmacro URAGE_MOVE_ENV_FILE "$UrageOldRuntime\bots\telegram-bot\.env" "$UrageAppData\data\messenger-bots\telegram-bot" ".env"
    !insertmacro URAGE_MOVE_ENV_FILE "$UrageOldRuntime\bots\matrix-bot\.env" "$UrageAppData\data\messenger-bots\matrix-bot" ".env"
    !insertmacro URAGE_MOVE_ENV_FILE "$UrageOldRuntime\bots\whatsapp-bot\.env" "$UrageAppData\data\messenger-bots\whatsapp-bot" ".env"

    RMDir /r "$UrageOldRuntime.old"
    urage_hooks_replace:
    ClearErrors
    Rename "$UrageOldRuntime" "$UrageOldRuntime.old"
    IfErrors 0 urage_hooks_replaced
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Another program is still using files of ${PRODUCTNAME}. Close it, then click Retry.$\n$\nNothing has been replaced yet. Click Cancel to keep the installed version." /SD IDCANCEL IDRETRY urage_hooks_retry
      Abort "The installed version was kept because another program is using its files."
    urage_hooks_retry:
      !insertmacro URAGE_CLOSE_APP
      Goto urage_hooks_replace
    urage_hooks_replaced:
    RMDir /r "$UrageOldRuntime.old"
  urage_hooks_done:
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro URAGE_CLOSE_APP
!macroend
