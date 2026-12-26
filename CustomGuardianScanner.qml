import QtQuick
import Quickshell
import Quickshell.Io
import "PauseyModel.js" as Model

// Bounded custom guardian pack discovery under ~/.config/omarchy/pausey-pet/.
// Caps `find` output by file count and bytes, and verifies each guardian.json is a
// regular file within MAX_MANIFEST_BYTES via `stat` before FileView loads it.
Item {
  id: scanner

  property string customPetDir: ""
  property var discoveredGuardians: []
  property var issues: []
  property string legacyImagePath: ""

  property var _scanLooseImages: []
  property var _scanPackQueue: []
  property var _scanFilesByDir: ({})
  property var _scanParsedPacks: []
  property var _scanIssues: []
  property int _scanPackIdx: -1
  property int _scanToken: 0

  signal scanFinished()

  function scan() {
    if (!customPetScanner.running) customPetScanner.running = true
  }

  function finishScan() {
    var packs = Array.isArray(scanner._scanParsedPacks) ? scanner._scanParsedPacks.slice() : []
    packs.sort(function(a, b) {
      return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0)
    })
    var deduped = []
    var seenIds = {}
    var nextIssues = Array.isArray(scanner._scanIssues) ? scanner._scanIssues.slice() : []
    for (var i = 0; i < packs.length; i++) {
      var p = packs[i]
      if (!p || !p.id) continue
      if (seenIds[p.id]) {
        nextIssues.push({
          packDir: p.packDir,
          id: p.id,
          code: "duplicate_pack_id",
          message: "Duplicate guardian pack id '" + p.id + "' ignored"
        })
        continue
      }
      seenIds[p.id] = true
      deduped.push(p)
    }
    scanner.discoveredGuardians = deduped
    scanner.issues = nextIssues
    scanner.legacyImagePath = scanner._scanLooseImages.length > 0 ? scanner._scanLooseImages[0] : ""
    scanner.scanFinished()
  }

  function advanceScan(token) {
    if (token !== scanner._scanToken) return
    var nextIdx = scanner._scanPackIdx + 1
    if (nextIdx >= scanner._scanPackQueue.length) {
      finishScan()
      return
    }
    scanner._scanPackIdx = nextIdx
    var entry = scanner._scanPackQueue[nextIdx]
    packManifestStat.activeToken = token
    packManifestStat.activeIdx = nextIdx
    packManifestStat.command = ["stat", "-c", "%F:%s", entry.manifestPath]
    packManifestStat.running = true
  }

  // Verify guardian.json is a regular file within MAX_MANIFEST_BYTES before FileView loads it.
  Process {
    id: packManifestStat
    property int activeToken: 0
    property int activeIdx: -1
    property string stdoutBuf: ""
    stdout: SplitParser {
      splitMarker: ""
      onRead: function(chunk) {
        if (packManifestStat.stdoutBuf.length < 256) {
          packManifestStat.stdoutBuf += String(chunk || "").slice(0, 256 - packManifestStat.stdoutBuf.length)
        }
      }
    }
    onStarted: stdoutBuf = ""
    onExited: function(code) {
      if (activeToken !== scanner._scanToken || activeIdx !== scanner._scanPackIdx) return
      var item = scanner._scanPackQueue[activeIdx]
      var raw = stdoutBuf
      stdoutBuf = ""
      if (!item) return
      var check = code === 0
        ? Model.parseManifestStat(raw, Model.MAX_MANIFEST_BYTES)
        : { ok: false, code: "manifest_stat_failed", message: "Unable to stat guardian.json" }
      if (!check.ok) {
        var nextIssues = scanner._scanIssues.slice()
        nextIssues.push({
          packDir: item.packDir,
          id: item.dirName,
          code: check.code,
          message: check.message
        })
        scanner._scanIssues = nextIssues
        var tok = activeToken
        Qt.callLater(function() { scanner.advanceScan(tok) })
        return
      }
      packManifestReader.activeToken = activeToken
      packManifestReader.activeIdx = activeIdx
      if (packManifestReader.path === item.manifestPath) {
        packManifestReader.reload()
      } else {
        packManifestReader.path = item.manifestPath
      }
    }
  }

  FileView {
    id: packManifestReader
    printErrors: false
    property int activeToken: 0
    property int activeIdx: -1
    onLoaded: {
      if (activeToken !== scanner._scanToken || activeIdx !== scanner._scanPackIdx) return
      var item = scanner._scanPackQueue[activeIdx]
      if (item) {
        var relFiles = scanner._scanFilesByDir[item.dirName] || {}
        var parsed = Model.parseGuardianManifest(packManifestReader.text(), item.dirName, item.packDir, relFiles)
        if (parsed.ok && parsed.pack) {
          var nextPacks = scanner._scanParsedPacks.slice()
          nextPacks.push(parsed.pack)
          scanner._scanParsedPacks = nextPacks
          if (Array.isArray(parsed.issues) && parsed.issues.length > 0) {
            scanner._scanIssues = scanner._scanIssues.concat(parsed.issues)
          }
        } else if (parsed.issue) {
          var nextIssues = scanner._scanIssues.slice()
          nextIssues.push(parsed.issue)
          scanner._scanIssues = nextIssues
        }
      }
      var tok = activeToken
      Qt.callLater(function() { scanner.advanceScan(tok) })
    }
    onLoadFailed: {
      if (activeToken !== scanner._scanToken || activeIdx !== scanner._scanPackIdx) return
      var item = scanner._scanPackQueue[activeIdx]
      if (item) {
        var nextIssues = scanner._scanIssues.slice()
        nextIssues.push({
          packDir: item.packDir,
          id: item.dirName,
          code: "manifest_read_failed",
          message: "Failed to read guardian.json"
        })
        scanner._scanIssues = nextIssues
      }
      var tok = activeToken
      Qt.callLater(function() { scanner.advanceScan(tok) })
    }
  }

  Process {
    id: customPetScanner
    command: ["find", scanner.customPetDir, "-maxdepth", "4", "-type", "f", "-print0"]
    property string stdoutBuf: ""
    property int fileCount: 0
    property bool truncated: false
    stdout: SplitParser {
      splitMarker: ""
      onRead: function(chunk) {
        if (customPetScanner.truncated) return
        var next = Model.appendCustomScanChunk(
          customPetScanner.stdoutBuf,
          chunk,
          customPetScanner.fileCount,
          Model.MAX_CUSTOM_SCAN_BYTES,
          Model.MAX_CUSTOM_SCAN_FILES
        )
        customPetScanner.stdoutBuf = next.buf
        customPetScanner.fileCount = next.fileCount
        if (next.truncated) {
          customPetScanner.truncated = true
          customPetScanner.running = false
        }
      }
    }
    onStarted: {
      stdoutBuf = ""
      fileCount = 0
      truncated = false
    }
    onExited: function(code) {
      scanner._scanToken += 1
      var token = scanner._scanToken
      var wasTruncated = truncated
      var raw = stdoutBuf
      stdoutBuf = ""
      fileCount = 0
      truncated = false
      if (code === 0 || wasTruncated) {
        if (wasTruncated) {
          var lastNul = raw.lastIndexOf("\0")
          raw = lastNul >= 0 ? raw.slice(0, lastNul + 1) : ""
        }
        var lines = raw.split("\0").filter(function(s) { return s.length > 0 })
        var classified = Model.classifyCustomPetFiles(lines, scanner.customPetDir)
        scanner._scanLooseImages = classified.looseImages
        scanner._scanPackQueue = classified.packs
        scanner._scanFilesByDir = classified.filesByDir
        scanner._scanParsedPacks = []
        scanner._scanIssues = wasTruncated ? [{
          packDir: scanner.customPetDir,
          id: "",
          code: "custom_scan_truncated",
          message: "Custom guardian scan capped at " + Model.MAX_CUSTOM_SCAN_FILES + " files / " + Model.MAX_CUSTOM_SCAN_BYTES + " bytes"
        }] : []
        scanner._scanPackIdx = -1
        scanner.advanceScan(token)
      } else {
        scanner._scanLooseImages = []
        scanner._scanPackQueue = []
        scanner._scanFilesByDir = ({})
        scanner._scanParsedPacks = []
        scanner._scanIssues = []
        scanner._scanPackIdx = -1
        scanner.finishScan()
      }
    }
  }
}
