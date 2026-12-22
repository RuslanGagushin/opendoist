; The versions before Tauri were installed by electron-builder, in a folder of their own: this
; installer takes such a version away first. What it saved in %APPDATA%\OpenDoist stays, and the
; new version reads it at its first start (src/legacy.rs).
!macro NSIS_HOOK_PREINSTALL
  ; electron-builder's key for app.opendoist.client
  ReadRegStr $R0 HKCU "Software\f2324cef-1c41-5ba0-8455-c595df584251" "InstallLocation"
  ${If} $R0 != ""
  ${AndIf} ${FileExists} "$R0\Uninstall OpenDoist.exe"
    ; _?= keeps the uninstaller where it is, so that this one waits for it.
    ExecWait '"$R0\Uninstall OpenDoist.exe" /S /currentuser _?=$R0'
    Delete "$R0\Uninstall OpenDoist.exe"
    RMDir "$R0"
  ${EndIf}
!macroend
