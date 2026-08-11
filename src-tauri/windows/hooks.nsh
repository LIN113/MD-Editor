; Add an explicit Explorer context-menu verb without changing the user's
; default Markdown application. SHCTX follows the NSIS installation scope.
!macro REGISTER_MARKDOWN_CONTEXT_MENU EXTENSION
  WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\${EXTENSION}\shell\MDEditor.Open" "MUIVerb" "使用 MD-Editor 打开"
  WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\${EXTENSION}\shell\MDEditor.Open" "Icon" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0"
  WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\${EXTENSION}\shell\MDEditor.Open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
!macroend

!macro UNREGISTER_MARKDOWN_CONTEXT_MENU EXTENSION
  DeleteRegKey SHCTX "Software\Classes\SystemFileAssociations\${EXTENSION}\shell\MDEditor.Open"
!macroend

!macro REFRESH_EXPLORER_FILE_ASSOCIATIONS
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

; Keep the stable product name used by Windows upgrade/uninstall detection, but
; normalize Tauri's default current-user install path to avoid a space in it.
!macro NSIS_HOOK_PREINSTALL
  ${If} "$INSTDIR" == "$LOCALAPPDATA\MD Editor"
    StrCpy $INSTDIR "$LOCALAPPDATA\MD_Editor"
    SetOutPath "$INSTDIR"
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  !insertmacro REGISTER_MARKDOWN_CONTEXT_MENU ".md"
  !insertmacro REGISTER_MARKDOWN_CONTEXT_MENU ".markdown"
  !insertmacro REFRESH_EXPLORER_FILE_ASSOCIATIONS
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro UNREGISTER_MARKDOWN_CONTEXT_MENU ".md"
  !insertmacro UNREGISTER_MARKDOWN_CONTEXT_MENU ".markdown"
  !insertmacro REFRESH_EXPLORER_FILE_ASSOCIATIONS
!macroend
