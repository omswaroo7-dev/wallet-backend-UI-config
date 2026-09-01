!include "nsDialogs.nsh"
!include "LogicLib.nsh"
!ifndef MUI_BGCOLOR
  !define MUI_BGCOLOR "0B0B0B"
!endif
!ifndef MUI_TEXTCOLOR
  !define MUI_TEXTCOLOR "F4F1E8"
!endif
!ifndef MUI_BGCOLOR_SECONDARY
  !define MUI_BGCOLOR_SECONDARY "151515"
!endif
Var WalletPreferencesDialog
Var WalletDesktopShortcut
Var WalletStartupNote
!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Welcome to WALLET Setup"
  !define MUI_WELCOMEPAGE_TEXT "Install WALLET, the premium financial desktop experience by GOST.$\r$\n$\r$\nSetup runs as your Windows user and does not require permanent administrator access."
  !insertmacro MUI_PAGE_WELCOME
!macroend
!macro customPageAfterChangeDir
  Page custom WalletPreferencesCreate WalletPreferencesLeave
!macroend
Function WalletPreferencesCreate
  !insertmacro MUI_HEADER_TEXT "Optional Preferences" "Choose lightweight setup preferences."
  nsDialogs::Create 1018
  Pop $WalletPreferencesDialog
  ${If} $WalletPreferencesDialog == error
    Abort
  ${EndIf}
  ${NSD_CreateCheckbox} 0 14u 100% 18u "Create a Desktop shortcut"
  Pop $WalletDesktopShortcut
  ${NSD_Check} $WalletDesktopShortcut
  ${NSD_CreateLabel} 0 45u 100% 38u "WALLET stores application preferences in your Windows user profile. Uninstall does not silently erase WALLET user data or financial records."
  Pop $WalletStartupNote
  nsDialogs::Show
FunctionEnd
Function WalletPreferencesLeave
  ${NSD_GetState} $WalletDesktopShortcut $0
FunctionEnd
!macro customHeader
  BrandingText "GOST · WALLET"
!macroend
