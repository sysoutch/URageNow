; URage NOW NSIS installer hooks (bundle.windows.nsis.installerHooks).
;
; Updating over an older install does not delete files the new version no
; longer ships. Older builds put .env files (with tokens and passwords), the
; messenger bots' modules, the tools catalogue and even user data
; (node_modules\@urage\data) inside runtime-bundle. Before the new files are
; copied:
;   1. move the user's .env settings into the app data folder, where the
;      runtime reads them now, without overwriting anything already there;
;   2. remove the old runtime-bundle so nothing stale survives the update.

Var UrageAppData
Var UrageOldRuntime

!macro URAGE_MOVE_ENV_FILE SOURCE TARGET_DIR TARGET_NAME
  IfFileExists "${SOURCE}" 0 +5
    CreateDirectory "${TARGET_DIR}"
    IfFileExists "${TARGET_DIR}\${TARGET_NAME}" +2 0
      CopyFiles /SILENT "${SOURCE}" "${TARGET_DIR}\${TARGET_NAME}"
    Delete "${SOURCE}"
!macroend

!macro NSIS_HOOK_PREINSTALL
  ; Tauri's app data folder: %APPDATA%\<identifier> for the current user.
  SetShellVarContext current
  StrCpy $UrageAppData "$APPDATA\com.uragestudio.dashboard"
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

    RMDir /r "$UrageOldRuntime"
  urage_hooks_done:
!macroend
