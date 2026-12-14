import QtQuick
import Quickshell
import Quickshell.Io
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "PauseyModel.js" as Model

BarWidget {
  id: root
  moduleName: "io.github.lizliz404.pausey"
  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  readonly property var service: bar && bar.shell ? bar.shell.serviceFor("io.github.lizliz404.pausey") : null
  readonly property bool isPreview: root.bar === null || root.moduleName === "preview"
  readonly property string statePath: Quickshell.env("HOME") + "/.local/state/omarchy-pausey/state.json"

  // Top-level reactive properties (synced live from Service, or set via `omarchy agent look plugin --set`).
  property string phase: Model.PHASES.WORKING
  property bool standby: false
  property string breakKind: Model.BREAK_KINDS.MICRO
  property string upcomingKind: Model.BREAK_KINDS.MICRO
  property int microBreaksSinceLong: 0
  property int microsPerLong: 2
  property int workedSeconds: 240
  property int workSeconds: 20 * 60
  property int breakCountedSeconds: 0
  property int breakDurationSeconds: 20
  property string pauseReason: ""
  property string deferReason: ""
  property string preset: "20-20-20"
  property bool strictMode: false
  property bool smartPauseEnabled: true
  property bool soundEnabled: true
  property string petPreset: "cat"
  property int completedToday: 0
  property int bypassesToday: 0
  property int maxBypasses: 2
  property int holdDurationMs: 2500

  property bool popupOpen: false
  property bool holdingShoo: false
  property real holdProgress: 0.0
  property string feedbackText: ""

  readonly property bool inBreak: Model.isBreakPhase(root.phase)
  readonly property bool isDeferred: !root.inBreak && !root.standby && root.deferReason !== ""
  readonly property int workRemainingSeconds: Math.max(0, root.workSeconds - root.workedSeconds)
  readonly property int breakRemainingSeconds: Math.max(0, root.breakDurationSeconds - root.breakCountedSeconds)
  readonly property int bypassesLeft: Math.max(0, root.maxBypasses - root.bypassesToday)
  readonly property string guardianGlyph: root.petPreset === "corgi" ? "󰏩" : (root.petPreset === "minimal" ? "󰔟" : "󰄛")

  Commons.Translations {
    id: strings
    directory: Qt.resolvedUrl("i18n")
  }

  function close() {
    root.popupOpen = false
    root.holdingShoo = false
    root.holdProgress = 0.0
    root.feedbackText = ""
  }

  function deferLabel(code) {
    if (code === Model.DEFER_REASONS.IN_CALL || code === Model.DEFER_REASONS.POST_CALL_GRACE) return strings.t("defer.call")
    if (code === Model.DEFER_REASONS.DND) return strings.t("defer.dnd")
    if (code === Model.DEFER_REASONS.FULLSCREEN) return strings.t("defer.fullscreen")
    if (code === Model.DEFER_REASONS.TYPING_GRACE) return strings.t("defer.typing")
    return ""
  }

  function barText() {
    if (root.standby && !root.inBreak) return "󰒲"
    if (root.phase === Model.PHASES.BREAK_PAUSED) return "󰏦 " + strings.t("bar.paused")
    if (root.inBreak) return "󰏦 " + Model.formatMMSS(root.breakRemainingSeconds)
    if (root.isDeferred) return root.guardianGlyph + " " + strings.t("bar.waiting")
    return root.guardianGlyph + " " + Model.formatCompactDuration(root.workRemainingSeconds)
  }

  function barTooltip() {
    var raw = ""
    if (root.standby && !root.inBreak) raw = strings.t("tooltip.standby")
    else if (root.phase === Model.PHASES.BREAK_PAUSED) raw = strings.t("tooltip.break_paused")
    else if (root.inBreak) raw = strings.t("tooltip.break_active").arg(Model.formatMMSS(root.breakRemainingSeconds))
    else if (root.isDeferred) raw = strings.t("tooltip.deferred").arg(deferLabel(root.deferReason))
    else {
      raw = (root.upcomingKind === Model.BREAK_KINDS.LONG
        ? strings.t("tooltip.next_long")
        : strings.t("tooltip.next_micro")).arg(Model.formatCompactDuration(root.workRemainingSeconds))
    }
    return Model.sanitizeText(raw, 180)
  }

  function applySnapshot(obj) {
    if (!obj || typeof obj !== "object") return
    root.phase = String(obj.phase || Model.PHASES.WORKING)
    root.standby = obj.standby === true
    root.breakKind = obj.breakKind === Model.BREAK_KINDS.LONG ? Model.BREAK_KINDS.LONG : Model.BREAK_KINDS.MICRO
    if (obj.settings) {
      root.preset = Model.normalizePreset(obj.settings.preset)
      root.workSeconds = Model.clampInt(obj.settings.workSeconds, 60, 4 * 3600, 20 * 60)
      root.microsPerLong = Model.clampInt(obj.settings.microsPerLong, 0, 8, 2)
      root.strictMode = obj.settings.strictMode === true
      root.smartPauseEnabled = obj.settings.smartPauseEnabled !== false
      root.soundEnabled = obj.settings.soundEnabled !== false
      root.petPreset = Model.normalizePetPreset(obj.settings.petPreset)
      root.maxBypasses = Model.clampInt(obj.settings.maxBypassesPerDay, 0, 10, 2)
      root.holdDurationMs = root.strictMode ? 3000 : 2500
      var microSec = Model.clampInt(obj.settings.microBreakSeconds, 10, 5 * 60, 20)
      var longSec = Model.clampInt(obj.settings.longBreakSeconds, 30, 30 * 60, 180)
      root.breakDurationSeconds = root.breakKind === Model.BREAK_KINDS.LONG ? longSec : microSec
    }
    root.microBreaksSinceLong = Model.clampInt(obj.microBreaksSinceLong, 0, Math.max(0, root.microsPerLong), 0)
    root.upcomingKind = root.microsPerLong <= 0 || root.microBreaksSinceLong >= root.microsPerLong
      ? Model.BREAK_KINDS.LONG : Model.BREAK_KINDS.MICRO
    root.workedSeconds = Model.clampInt(obj.workedSeconds, 0, root.workSeconds, 0)
    root.breakCountedSeconds = Model.clampInt(obj.breakCountedSeconds, 0, root.breakDurationSeconds, 0)
    root.pauseReason = Model.sanitizeText(obj.pauseReason || "", 32)
    root.deferReason = obj.smartPause ? Model.sanitizeText(obj.smartPause.deferReason || "", 32) : ""
    root.completedToday = Model.clampInt(obj.completedToday, 0, 500, 0)
    root.bypassesToday = Model.clampInt(obj.bypassesToday, 0, 50, 0)
  }

  function syncFromService() {
    if (root.isPreview || !root.service || !root.service.modelState) return
    applySnapshot(root.service.modelState)
  }

  function syncFromFile() {
    if (root.isPreview || root.service) return
    try {
      applySnapshot(JSON.parse(stateWatcher.text()))
    } catch (e) {}
  }

  function invokeIpc(args) {
    if (!root.bar) return
    root.bar.run("omarchy-shell io.github.lizliz404.pausey " + args)
  }

  function triggerBreakAction() {
    if (root.service) root.service.triggerBreakNow("")
    else invokeIpc("breakNow")
    root.close()
  }

  function showOverlayAction() {
    if (root.service) root.service.showBreakOverlay()
    else invokeIpc("showOverlay")
    root.close()
  }

  function toggleStandbyAction() {
    if (root.service) root.service.toggleStandby()
    else invokeIpc("toggleStandby")
  }

  function resetWorkAction() {
    if (root.service) root.service.resetWork()
    else invokeIpc("resetWork")
  }

  function selectPreset(id) {
    var clean = Model.normalizePreset(id)
    if (root.service) root.service.setPreset(clean)
    else invokeIpc("setPreset " + clean)
    root.preset = clean
  }

  function selectPet(presetId) {
    var clean = Model.normalizePetPreset(presetId)
    if (root.service) root.service.setPetPreset(clean)
    else invokeIpc("setPet " + clean)
    root.petPreset = clean
  }

  function toggleStrictAction() {
    if (root.service) root.service.toggleStrictMode()
    else invokeIpc("toggleStrict")
  }

  function toggleSoundAction() {
    if (root.service) root.service.toggleSound()
    else invokeIpc("toggleSound")
  }

  function toggleSmartPauseAction() {
    if (root.service) root.service.toggleSmartPause()
    else invokeIpc("toggleSmartPause")
  }

  function beginPopupShoo() {
    if (root.bypassesLeft <= 0) {
      root.feedbackText = strings.t("bypass.exhausted")
      return
    }
    root.feedbackText = ""
    root.holdProgress = 0.0
    root.holdingShoo = true
  }

  function cancelPopupShoo() {
    root.holdingShoo = false
    root.holdProgress = 0.0
  }

  function completePopupShoo() {
    root.holdingShoo = false
    root.holdProgress = 0.0
    if (root.service) {
      var res = root.service.submitEmergencyBypass(strings.t("bypass.audit_shoo"))
      if (res && res.ok) root.close()
      else if (res && res.error === "limit_reached") root.feedbackText = strings.t("bypass.exhausted")
    }
  }

  Timer {
    id: popupHoldTimer
    interval: 40
    repeat: true
    running: root.holdingShoo && root.bypassesLeft > 0
    onTriggered: {
      var step = 40 / Math.max(1000, root.holdDurationMs)
      root.holdProgress = Math.min(1.0, root.holdProgress + step)
      if (root.holdProgress >= 1.0) {
        popupHoldTimer.stop()
        root.completePopupShoo()
      }
    }
  }

  Connections {
    target: root.service
    function onRevisionChanged() { root.syncFromService() }
  }

  FileView {
    id: stateWatcher
    path: root.isPreview ? "" : root.statePath
    watchChanges: !root.isPreview && !root.service
    printErrors: false
    onLoaded: root.syncFromFile()
    onFileChanged: stateWatcher.reload()
  }

  Component.onCompleted: {
    if (!root.isPreview) {
      if (root.service) root.syncFromService()
      else stateWatcher.reload()
    }
  }

  WidgetButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    text: root.barText()
    tooltipText: root.barTooltip()
    active: (root.phase === Model.PHASES.WARNING && !root.isDeferred) || root.inBreak
    dimmed: (root.standby && !root.inBreak) || root.isDeferred
    onPressed: function(mouseButton) {
      if (mouseButton === Qt.LeftButton) {
        root.popupOpen = !root.popupOpen
      } else if (mouseButton === Qt.RightButton && !root.inBreak) {
        root.toggleStandbyAction()
      }
    }
  }

  PopupCard {
    id: popup
    anchorItem: root
    bar: root.bar
    owner: root
    open: root.popupOpen
    contentWidth: popup.fittedContentWidth(Style.space(324))
    contentHeight: popup.fittedContentHeight(popupContent.implicitHeight)

    PopupContent {
      id: popupContent
      width: parent.width
      phase: root.phase
      standby: root.standby
      breakKind: root.breakKind
      upcomingKind: root.upcomingKind
      microBreaksSinceLong: root.microBreaksSinceLong
      microsPerLong: root.microsPerLong
      workedSeconds: root.workedSeconds
      workSeconds: root.workSeconds
      breakCountedSeconds: root.breakCountedSeconds
      breakDurationSeconds: root.breakDurationSeconds
      deferReason: root.deferReason
      preset: root.preset
      strictMode: root.strictMode
      smartPauseEnabled: root.smartPauseEnabled
      soundEnabled: root.soundEnabled
      petPreset: root.petPreset
      completedToday: root.completedToday
      bypassesToday: root.bypassesToday
      maxBypasses: root.maxBypasses
      holdingShoo: root.holdingShoo
      holdProgress: root.holdProgress
      feedbackText: root.feedbackText
      onTakeBreakRequested: root.triggerBreakAction()
      onReturnBreakRequested: root.showOverlayAction()
      onToggleStandbyRequested: root.toggleStandbyAction()
      onResetWorkRequested: root.resetWorkAction()
      onPresetSelected: function(id) { root.selectPreset(id) }
      onPetSelected: function(id) { root.selectPet(id) }
      onToggleStrictRequested: root.toggleStrictAction()
      onToggleSmartPauseRequested: root.toggleSmartPauseAction()
      onToggleSoundRequested: root.toggleSoundAction()
      onShooPressed: root.beginPopupShoo()
      onShooReleased: root.cancelPopupShoo()
    }
  }
}
